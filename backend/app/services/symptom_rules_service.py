from dataclasses import dataclass
from typing import Dict, List, Optional

from app.schemas.symptom import (
    ClinicalRuleGovernance,
    DurationCode,
    FollowUpAnswer,
    FollowUpQuestionKey,
    ProgressionCode,
    RiskCategory,
    SeverityCode,
    SymptomCategoryCode,
    VitalContextSnapshot,
)

RULE_SET_VERSION = "0.1.0-demo"
RULE_VALIDATION_STATUS = "NOT_CLINICALLY_VALIDATED"
RULE_SOURCE_REFERENCE = (
    "AarogyaPod Software Demonstration Rule Scaffold (pending formal clinician validation)"
)
PRELIMINARY_DISCLAIMER = (
    "This is a preliminary screening assessment, not a medical diagnosis. "
    "Please consult a qualified healthcare professional for medical advice."
)

IMPORTANT_LIMITATIONS: List[str] = [
    "Software demonstration rule set (NOT_CLINICALLY_VALIDATED); requires qualified clinician approval prior to real-world clinical deployment.",
    "This kiosk never diagnoses diseases, prescribes medicines, or replaces a doctor.",
    "Simulated vital readings (when present) are demonstration-only and are excluded from risk calculation.",
    "Answering 'No' or 'Not sure' to screening questions does not rule out underlying medical conditions.",
]


@dataclass(frozen=True)
class DeterministicRuleEvaluation:
    risk_category: RiskCategory
    risk_rule_ids: List[str]
    triggered_rules: List[ClinicalRuleGovernance]
    rule_set_version: str
    rule_validation_status: str
    is_demonstration_only: bool
    recommended_next_step: str
    assessment_summary: str
    disclaimer: str
    important_limitations: List[str]


def _make_rule(rule_id: str, rationale: str) -> ClinicalRuleGovernance:
    return ClinicalRuleGovernance(
        rule_id=rule_id,
        source_reference=RULE_SOURCE_REFERENCE,
        version=RULE_SET_VERSION,
        review_status="pending_clinician_review",
        review_date=None,
        clinician_approved=False,
        validation_status="NOT_CLINICALLY_VALIDATED",
        rationale=rationale,
    )


def evaluate_deterministic_rules(
    *,
    selected_categories: List[SymptomCategoryCode],
    free_text_description: Optional[str],
    duration_code: DurationCode,
    severity: SeverityCode,
    progression: ProgressionCode,
    additional_answers: Dict[FollowUpQuestionKey, FollowUpAnswer],
    vital_context: Optional[VitalContextSnapshot] = None,
) -> DeterministicRuleEvaluation:
    """
    Evaluate explicit, deterministic, Gemini-independent preliminary screening rules.

    Safety invariants:
    - Never uses Gemini output to downgrade risk.
    - Never invents unvalidated numeric vital thresholds.
    - Never treats simulated vitals (is_simulated=True) as clinical inputs.
    """
    triggered: List[ClinicalRuleGovernance] = []

    has_breathing_flag = (
        "difficulty_breathing" in selected_categories
        or additional_answers.get("has_difficulty_breathing") == "yes"
    )
    has_chest_flag = (
        "chest_discomfort" in selected_categories
        or additional_answers.get("has_chest_discomfort") == "yes"
    )
    has_unconscious_flag = additional_answers.get("lost_consciousness") == "yes"

    if has_breathing_flag:
        triggered.append(
            _make_rule(
                "RULE_DEMO_EMERG_BREATHING",
                "Reported difficulty breathing flagged under demonstration escalation rule.",
            )
        )
    if has_chest_flag:
        triggered.append(
            _make_rule(
                "RULE_DEMO_EMERG_CHEST",
                "Reported chest discomfort flagged under demonstration escalation rule.",
            )
        )
    if has_unconscious_flag:
        triggered.append(
            _make_rule(
                "RULE_DEMO_EMERG_UNCONSCIOUS",
                "Reported fainting or loss of consciousness flagged under demonstration escalation rule.",
            )
        )

    # Note: Even if vital_context is present and simulated, do NOT compute clinical cutoffs from it.
    if vital_context and vital_context.is_simulated:
        # Explicit audit marker that simulated M5 readings were excluded from clinical evaluation.
        pass

    if triggered:
        risk_category: RiskCategory = "emergency_attention"
        recommended_next_step = (
            "Seek immediate in-person attention from a qualified healthcare professional or local "
            "emergency medical service. This station has not contacted emergency services automatically."
        )
    else:
        urgent_triggers: List[ClinicalRuleGovernance] = []
        if severity in ("severe", "very_severe"):
            urgent_triggers.append(
                _make_rule(
                    "RULE_DEMO_URGENT_HIGH_SEVERITY",
                    f"Reported symptom severity '{severity}' triggers timely medical review.",
                )
            )
        if additional_answers.get("repeated_vomiting") == "yes":
            urgent_triggers.append(
                _make_rule(
                    "RULE_DEMO_URGENT_VOMITING",
                    "Reported repeated vomiting triggers timely medical review.",
                )
            )
        if additional_answers.get("severe_weakness") == "yes":
            urgent_triggers.append(
                _make_rule(
                    "RULE_DEMO_URGENT_WEAKNESS",
                    "Reported severe weakness triggers timely medical review.",
                )
            )
        if progression == "getting_worse":
            urgent_triggers.append(
                _make_rule(
                    "RULE_DEMO_URGENT_WORSENING",
                    "Symptoms reported as getting worse warrant prompt healthcare review.",
                )
            )
        if duration_code in ("more_than_week", "more_than_month") and severity in (
            "moderate",
            "severe",
            "very_severe",
        ):
            urgent_triggers.append(
                _make_rule(
                    "RULE_DEMO_URGENT_PERSISTENT",
                    "Longer symptom duration with non-mild severity warrants timely review.",
                )
            )

        if urgent_triggers:
            triggered.extend(urgent_triggers)
            risk_category = "urgent_medical_review"
            recommended_next_step = (
                "Arrange a prompt review with a qualified healthcare worker or doctor today."
            )
        elif (
            selected_categories == ["other"]
            and not free_text_description
            and duration_code == "not_sure"
            and severity == "not_sure"
            and progression == "not_sure"
        ):
            triggered.append(
                _make_rule(
                    "RULE_DEMO_INSUFFICIENT_INFO",
                    "Too little structured or descriptive symptom detail provided for preliminary sorting.",
                )
            )
            risk_category = "insufficient_information"
            recommended_next_step = (
                "Insufficient screening detail was entered. Please speak with a healthcare worker "
                "or doctor for an in-person evaluation."
            )
        else:
            triggered.append(
                _make_rule(
                    "RULE_DEMO_ROUTINE_BASELINE",
                    "No demonstration urgent warning flags were selected; qualified human review is still required.",
                )
            )
            risk_category = "routine_medical_review"
            recommended_next_step = (
                "Schedule a routine review with a qualified healthcare worker or doctor. "
                "Seek earlier help if new symptoms appear or existing symptoms worsen."
            )

    formatted_categories = ", ".join(cat.replace("_", " ") for cat in selected_categories)
    summary = (
        f"Software demonstration preliminary screening summary ({RULE_VALIDATION_STATUS}): "
        f"Reported symptom categories: {formatted_categories}; duration: {duration_code.replace('_', ' ')}; "
        f"severity: {severity.replace('_', ' ')}; change: {progression.replace('_', ' ')}."
    )

    return DeterministicRuleEvaluation(
        risk_category=risk_category,
        risk_rule_ids=[rule.rule_id for rule in triggered],
        triggered_rules=triggered,
        rule_set_version=RULE_SET_VERSION,
        rule_validation_status=RULE_VALIDATION_STATUS,
        is_demonstration_only=True,
        recommended_next_step=recommended_next_step,
        assessment_summary=summary,
        disclaimer=PRELIMINARY_DISCLAIMER,
        important_limitations=list(IMPORTANT_LIMITATIONS),
    )
