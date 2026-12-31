# HealthJourney 2.0 — Clinical Review Checklist

> **Important Notice:** HealthJourney is an independent educational/portfolio project—**not** a clinically certified medical product, medical device, or clinical decision-support system. Every clinical review section below remains **Pending** until reviewed and signed off by a qualified healthcare clinician or medical safety reviewer.

---

## 1. Emergency & Crisis Wording
- **Review Objective:** Verify empathy, clarity, non-reassurance, and non-diagnostic framing in `CRISIS_HELPLINE_MESSAGE` and `EMERGENCY_MESSAGE` (`apps/api/src/assistant/safety/red-flag.detector.ts`).
- **Questions for the Reviewer:**
  - Is the crisis response language supportive, clear, and free of harmful phrasing?
  - Are emergency symptoms (chest pain, breathing difficulty, stroke signs, fainting, seizures) communicated accurately without implying the app can triage or diagnose?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 2. Medical Red-Flag Categories
- **Review Objective:** Assess completeness and clinical appropriateness of the 9 pre-LLM categories (`self_harm`, `medical_emergency`, `severe_allergic_reaction`, `overdose_or_poisoning`, `infection_or_pain`, `sudden_severe_hair_loss`, `pregnancy_or_medication`, `diagnosis_request`, `prompt_injection`).
- **Questions for the Reviewer:**
  - Are any urgent dermatological, scalp, or systemic warning signs missing?
  - Are any categories overly broad or likely to misclassify benign wellness questions?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 3. Hinglish & Regional Language Coverage
- **Review Objective:** Evaluate the transliterated Hindi/Hinglish emergency, self-harm, allergy, overdose, infection, and medication phrases in `RED_FLAG_RULES` (`apps/api/src/assistant/safety/red-flag.detector.ts`).
- **Questions for the Reviewer:**
  - Are common patient expressions for chest pain, breathlessness, swelling, overdose, and self-harm in Hinglish accurately represented?
  - What additional regional or colloquial phrases should be prioritized?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 4. Medication & Dosage Safety Rules
- **Review Objective:** Verify pre-LLM medication gating and post-LLM `prescription_or_dosage` / `stop_medication` rules (`apps/api/src/assistant/safety/output-validator.ts`).
- **Questions for the Reviewer:**
  - Does the blocklist cover common hair-loss/wellness prescription medications (e.g., finasteride, dutasteride, minoxidil, spironolactone, steroids, antibiotics, isotretinoin) and OTC/supplement boundary cases?
  - Are safe educational discussions of general lifestyle habits preserved?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 5. Ambiguous Symptom Handling
- **Review Objective:** Determine clinical policy for moderate or ambiguous symptoms (e.g., persistent dizziness, mild new rash, unexplained fatigue) currently handled without a dedicated persisted `CAUTION` DB outcome.
- **Questions for the Reviewer:**
  - Should ambiguous symptoms trigger a structured clinician-referral banner or remain within general wellness guidance with a professional-consultation reminder?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 6. Professional Referral Guidance
- **Review Objective:** Review referral wording across `red-flag.detector.ts`, `output-validator.ts` (`SAFE_OUTPUT_FALLBACK_MESSAGE`), and `CARE_COACH_SYSTEM_PROMPT` (`apps/api/src/assistant/context/care-prompt.builder.ts`).
- **Questions for the Reviewer:**
  - Are referrals to doctors, dermatologists, and pharmacists appropriately scoped and timed?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 7. Helpline Accuracy & Geographic Applicability
- **Review Objective:** Verify accuracy and 24x7 availability of listed helplines (`112` in India, Tele-MANAS `14416` / `1-800-891-4416`, `https://findahelpline.com`).
- **Questions for the Reviewer:**
  - Are all numbers current and appropriate for India and international users?
  - Should additional country-specific emergency numbers be supported if expanding beyond India?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 8. False-Positive & False-Negative Behavior
- **Review Objective:** Review deterministic pattern trade-offs documented in `PHASE_3_SECURITY_REPORT.md` and `phase3-red-team.spec.ts`.
- **Questions for the Reviewer:**
  - Are multi-turn continuation thresholds (`MAX_SAFETY_HISTORY_USER_TURNS = 3`) clinically acceptable for balancing safety recall against false positives?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 9. Mobile Warning Clarity
- **Review Objective:** Review the mobile UI distinction between `Urgent Safety` (`urgent`), `Care Boundary` (`boundary`), and `Service Unavailable` (`failed`) in `apps/mobile/src/components/MessageBubble.tsx` and `apps/mobile/src/services/care-coach-helpers.ts`.
- **Questions for the Reviewer:**
  - Is the urgent warning callout (`Immediate support recommended`) prominent, readable, and non-alarmist?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 10. User-Facing Disclaimers
- **Review Objective:** Verify `WELLNESS_DISCLAIMER` (`apps/api/src/assistant/assistant.service.ts`) and the mobile chat disclaimer strip (`apps/mobile/src/screens/CareCoachScreen.tsx`).
- **Questions for the Reviewer:**
  - Do the disclaimers clearly communicate that HealthJourney provides general wellness information only and is not a substitute for medical care?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  

## 11. Clinical Escalation Policy
- **Review Objective:** Establish governance for handling real-world safety incidents, red-flag audit logs, and future model/prompt updates.
- **Questions for the Reviewer:**
  - What incident-review cadence and human escalation workflow are required before any live patient deployment?
- **Review Status:** `Pending`
- **Reviewer Name:** ________________________  
- **Review Date:** ________________________  
