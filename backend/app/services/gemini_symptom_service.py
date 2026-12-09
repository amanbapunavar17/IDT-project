import json
from typing import List, Protocol

import httpx
from pydantic import ValidationError

from app.core.config import settings
from app.core.logging import logger
from app.schemas.symptom import (
    DurationCode,
    GeminiExtractionOutput,
    GeminiProcessingResult,
    ProgressionCode,
    SeverityCode,
    SymptomCategoryCode,
)

GEMINI_INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"

_BANNED_CLINICAL_CLAIMS = (
    "diagnosed with",
    "confirmed diagnosis",
    "disease detected",
    "prescribe",
    "dosage",
    "mg ",
    "tablet",
    "antibiotic",
    "guaranteed healthy",
    "ai doctor",
)

_EXTRACTION_SYSTEM_INSTRUCTION = (
    "You are a structured symptom-extraction helper for a rural health kiosk. "
    "You are NOT a doctor. NEVER diagnose diseases, suggest diagnoses, prescribe medicines, "
    "recommend medication dosages, claim a patient is healthy, set urgency/risk levels, or "
    "invent symptoms or vital measurements not stated by the user. "
    "Only map explicitly described complaints to the allowed symptom categories, note any unclear "
    "details in missing_information, and write a brief, neutral plain_language_summary in the "
    "requested language summarizing only what was reported."
)


class GeminiSymptomGateway(Protocol):
    """Protocol allowing clean offline / unit-test doubles without calling Gemini API."""

    def is_configured(self) -> bool: ...

    def extract_symptom_info(
        self,
        *,
        selected_categories: List[SymptomCategoryCode],
        duration_code: DurationCode,
        severity: SeverityCode,
        progression: ProgressionCode,
        free_text_description: str,
        preferred_language: str,
    ) -> GeminiProcessingResult: ...


def _extract_output_text_from_interaction(data: dict) -> str:
    """Read model_output text safely from Gemini Interactions REST response."""
    steps = data.get("steps")
    if isinstance(steps, list):
        chunks: List[str] = []
        for step in reversed(steps):
            if isinstance(step, dict) and step.get("type") == "model_output":
                content = step.get("content")
                if isinstance(content, list):
                    for part in content:
                        if isinstance(part, dict) and part.get("type") == "text":
                            text = part.get("text")
                            if isinstance(text, str) and text.strip():
                                chunks.append(text)
                if chunks:
                    return "\n".join(chunks)

    # Fallback check if response includes top-level outputs/text helpers
    outputs = data.get("outputs")
    if isinstance(outputs, list):
        for item in reversed(outputs):
            if isinstance(item, dict) and isinstance(item.get("text"), str):
                return item["text"]

    raise ValueError("Gemini response did not include model_output text.")


def validate_gemini_json_payload(raw_text: str) -> GeminiExtractionOutput:
    """Validate structured JSON against strict Pydantic schema and clinical safety checks."""
    parsed_obj = json.loads(raw_text)
    validated = GeminiExtractionOutput.model_validate(parsed_obj)

    combined_lower = " ".join(
        [validated.plain_language_summary, *validated.missing_information]
    ).lower()
    if any(phrase in combined_lower for phrase in _BANNED_CLINICAL_CLAIMS):
        raise ValueError("Gemini output contained disallowed clinical or prescriptive language.")

    # Deduplicate mapped categories cleanly
    seen = set()
    validated.mapped_categories = [
        c for c in validated.mapped_categories if not (c in seen or seen.add(c))
    ]
    return validated


class HttpGeminiSymptomGateway:
    """Backend-only Gemini Interactions API client with strict timeout and privacy controls."""

    def is_configured(self) -> bool:
        return bool(settings.gemini_api_key and settings.gemini_api_key.strip())

    def extract_symptom_info(
        self,
        *,
        selected_categories: List[SymptomCategoryCode],
        duration_code: DurationCode,
        severity: SeverityCode,
        progression: ProgressionCode,
        free_text_description: str,
        preferred_language: str,
    ) -> GeminiProcessingResult:
        api_key = (settings.gemini_api_key or "").strip()
        if not api_key:
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="api_key_missing",
                model_used=None,
                extracted=None,
                status_detail="Gemini API key is not configured; local deterministic processing used.",
            )

        # Privacy rule: transmit ONLY anonymized symptom context, never patient PII or IDs.
        minimized_input = json.dumps(
            {
                "language": preferred_language,
                "selected_categories": selected_categories,
                "duration": duration_code,
                "severity": severity,
                "progression": progression,
                "patient_symptom_note": free_text_description[:1000],
            },
            ensure_ascii=False,
        )

        request_body = {
            "model": settings.gemini_model,
            "system_instruction": _EXTRACTION_SYSTEM_INSTRUCTION,
            "input": minimized_input,
            "store": False,
            "response_format": {
                "type": "text",
                "mime_type": "application/json",
                "schema": GeminiExtractionOutput.model_json_schema(),
            },
        }

        try:
            with httpx.Client(timeout=settings.gemini_timeout_seconds) as client:
                response = client.post(
                    GEMINI_INTERACTIONS_ENDPOINT,
                    headers={
                        "x-goog-api-key": api_key,
                        "Content-Type": "application/json",
                    },
                    json=request_body,
                )
        except httpx.TimeoutException:
            logger.warning("Gemini symptom extraction timed out; using deterministic fallback.")
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="timeout",
                model_used=settings.gemini_model,
                extracted=None,
                status_detail="Gemini request timed out; local deterministic processing used.",
            )
        except httpx.RequestError as exc:
            logger.warning(
                "Gemini symptom extraction unreachable (%s); using deterministic fallback.",
                type(exc).__name__,
            )
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="unavailable",
                model_used=settings.gemini_model,
                extracted=None,
                status_detail="Gemini service unreachable; local deterministic processing used.",
            )

        if response.status_code in (401, 403):
            logger.warning("Gemini authentication failed (HTTP %s).", response.status_code)
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="auth_failed",
                model_used=settings.gemini_model,
                extracted=None,
                status_detail="Gemini authentication failed; local deterministic processing used.",
            )

        if response.status_code == 429:
            logger.warning("Gemini rate limit reached (HTTP 429).")
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="rate_limited",
                model_used=settings.gemini_model,
                extracted=None,
                status_detail="Gemini rate limit exceeded; local deterministic processing used.",
            )

        if response.status_code >= 400:
            logger.warning("Gemini request failed (HTTP %s).", response.status_code)
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="unavailable",
                model_used=settings.gemini_model,
                extracted=None,
                status_detail="Gemini service returned an error; local deterministic processing used.",
            )

        try:
            payload = response.json()
            raw_text = _extract_output_text_from_interaction(payload)
            extracted = validate_gemini_json_payload(raw_text)
        except (ValueError, ValidationError, json.JSONDecodeError) as exc:
            logger.warning("Rejected invalid Gemini structured output: %s", type(exc).__name__)
            return GeminiProcessingResult(
                ai_assisted=False,
                ai_status="invalid_output",
                model_used=settings.gemini_model,
                extracted=None,
                status_detail="Gemini output failed validation; local deterministic processing used.",
            )

        return GeminiProcessingResult(
            ai_assisted=True,
            ai_status="completed",
            model_used=settings.gemini_model,
            extracted=extracted,
            status_detail="Structured symptom details extracted by backend Gemini service.",
        )


_default_gemini_gateway = HttpGeminiSymptomGateway()


def get_gemini_symptom_gateway() -> GeminiSymptomGateway:
    """FastAPI dependency returning the backend-only Gemini symptom gateway."""
    return _default_gemini_gateway
