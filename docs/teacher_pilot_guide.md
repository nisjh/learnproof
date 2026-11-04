# Teacher pilot guide

Use synthetic data until institutional permission, privacy arrangements and an appropriate pilot protocol are in place. Software controls do not provide those approvals.

## Create and administer a classroom assessment

1. Register a teacher account. Under **Classes**, create a class and copy its joining code/link.
2. Open **Materials**, upload a plain lesson PDF (up to 256 KiB), inspect extracted text or enter objectives manually, review supported concepts, and approve it.
3. Under **Assignments**, select your class, title and approved material. Choose **Core**, **Transfer**, or **Author supported questions**. Authoring adjusts eleven supported numeric question slots; the system generates and verifies their answer keys. It does not support arbitrary unverified question formats.
4. Select **Preview questions for approval**. Review all prompts, answers and explanations. Editing a parameter clears approval. Confirm suitability, then **Publish assessment**. The published question bank is fixed for every student receiving that assessment.
5. Students join using the class code, a learning name and private password. They open the assessment in **My Learning**, enter answers, confidence and optional reasoning, then complete probes, targeted practice and independent reassessment. Returning students uncheck **Join for the first time** and sign back in with the same credentials.
6. In **Learning Evidence**, select the assessment and inspect scores, uncertainty, evidence/probe/decision traces, confidence, hint usage, revisions and reflections. Review, reject or override a hypothesis with an observed reason. Completion reflects only the assigned reassessment criteria.
7. Export response evidence. Under **Pilot / Demo**, create an evaluation cohort and import independently scored baseline/post/delayed results using the documented format. Synthetic data is excluded by default. Optional walkthrough comments export only with explicit consent.

Keep student identity mappings outside LearnProof under school control. No student email is needed.

## Validate the same workflow with controlled students

Use the ordinary teacher workflow above and mark the assessment as containing only synthetic validation learners. Enroll two separate learning names in the same class and open the same published assessment. Controlled answers can give both 75% while one exhibits repeated factor-sign errors and the other repeated zero-product errors. Observe different confirmatory probes, first-priority practice, two-item reassessment sets and evidence-based recommendations. Correct, incomplete and ambiguous answers must also be checked. `tests/browser-classroom.mjs` automates this journey through normal accounts; it does not bypass enrollment or inject personalized decisions.

**Explore Demo** is an optional fixture convenience. Its two synthetic learner traces also use the ordinary enrollment, assessment and adaptive engine. It is not a separate product or diagnosis system. Synthetic histories are validation evidence, not educational impact results.

For supervised reassessment, enforce independent-work conditions yourself. Selecting supervised is an attestation, not proctoring. Unsupervised results must remain labeled accordingly. Ask students to avoid personal information in reasoning/reflection fields.

The parser accepts x, parentheses, rational constants, +/−, multiplication, constant division, and powers 0–2. Factor order and root order do not matter. Enter roots separated by commas. Unsupported notation displays manual review rather than invented correctness. Exact expanded equivalence alone does not demonstrate factorized form.

**Review needed** is an intended stopping condition. Discuss ambiguous responses before overriding. A failed reassessment stops automated practice; schedule teacher-led support and a separate reviewed follow-up rather than claiming mastery.

Legacy Quick/Independent/Full Cycle creation is accessible from Assignments. Existing settings, reports and research tools remain available under **Account & legacy tools**.
