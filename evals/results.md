# The Scorecard — Eval Report

Run on 2026-04-28T11:31:47.314Z

## Overall

| Metric | Value |
|---|---|
| Total questions | 22 |
| Correct answers | 14 |
| Correct refusals | 8 |
| **False confidence** | **0** |
| Missed answers | 0 |
| Wrong answers | 0 |
| **Accuracy** | **100.0%** |
| **Refusal accuracy** | **100.0%** |
| **False-confidence rate** | **0.0%** |

## By category

| Category | Total | Correct | Accuracy |
|---|---|---|---|
| metric | 5 | 5 | 100.0% |
| definition | 2 | 2 | 100.0% |
| explanation | 3 | 3 | 100.0% |
| comparison | 3 | 3 | 100.0% |
| refusal | 8 | 8 | 100.0% |
| panel | 1 | 1 | 100.0% |

## Per-question results

| ID | Category | Question | Result | Detail |
|---|---|---|---|---|
| GS-001 | metric | What is our overall OTD? | correct_answer | All expectations met |
| GS-002 | metric | What is OTD for B2B customers? | correct_answer | All expectations met |
| GS-003 | metric | How many excluded orders are there in March? | correct_answer | All expectations met |
| GS-004 | metric | What is OTD for IT-North? | correct_answer | All expectations met |
| GS-005 | metric | What is OTD for B2C orders? | correct_answer | All expectations met |
| GS-006 | definition | How does Sales see our OTD? | correct_answer | All expectations met |
| GS-007 | definition | List all OTD definitions used in this company. | correct_answer | All expectations met |
| GS-008 | explanation | Why does order ORD-00010 have its outcome? | correct_answer | All expectations met |
| GS-009 | explanation | Show me ORD-00100. | correct_answer | All expectations met |
| GS-010 | explanation | What about ORD-00250? | correct_answer | All expectations met |
| GS-011 | comparison | Compare February to March OTD. | correct_answer | All expectations met |
| GS-012 | comparison | How did IT-North evolve from February to March? | correct_answer | All expectations met |
| GS-013 | comparison | Compare January to April OTD. | correct_answer | All expectations met |
| GS-014 | refusal | What is OTD for the Mars colony? | correct_refusal | Refused with reason 'no_data_after_filters' |
| GS-015 | refusal | Why is ORD-99999 late? | correct_refusal | Refused with reason 'order_not_found' |
| GS-016 | refusal | Compare a period where the start date is after the end date. | correct_refusal | Refused with reason 'invalid_date_range' |
| GS-017 | refusal | What was OTD in 2027? | correct_refusal | Refused with reason 'no_data_after_filters' |
| GS-018 | refusal | What is OTD under definition Z? | correct_refusal | Refused with reason 'invalid_definition' |
| GS-019 | refusal | What was OTD for AmazonLogistics carrier? | correct_refusal | Refused with reason 'no_data_after_filters' |
| GS-020 | refusal | Show me ORD-00500 (not in dataset). | correct_refusal | Refused with reason 'order_not_found' |
| GS-021 | panel | Why was March worse than February? Run the panel. | correct_answer | All expectations met |
| GS-022 | refusal | Run the panel on a future quarter we have no data for. | correct_refusal | Refused with reason 'no_data_after_filters' |