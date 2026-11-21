// Fictional teacher-authored checks; no real learner or school data.
export const subjects = [
  {
    subject: "Biology", concept: "Plant nutrition", objective: "Distinguish photosynthesis inputs from sources of plant mass.",
    labels: ["Soil supplies most plant mass", "Sunlight is a material ingredient"],
    prompts: ["Which gas supplies carbon used to make sugars in photosynthesis?", "Which statement best explains where a growing plant gets most of its new dry mass?", "Which substance provides carbon atoms for new plant tissue?", "A seedling gains dry mass while its soil loses very little mass. Which source explains the gain?", "Light powers photosynthesis. Which option distinguishes energy from matter?"],
    options: [
      ["A. Carbon dioxide", "B. Oxygen", "C. Nitrogen", "D. Helium"],
      ["A. Carbon dioxide supplies carbon", "B. Soil becomes most of the plant", "C. Sunlight turns directly into plant matter", "D. I am not sure"],
      ["A. Carbon dioxide", "B. Sunlight", "C. Sound", "D. Oxygen only"],
      ["A. Carbon dioxide from air", "B. Most mass comes from soil", "C. Light is converted into atoms", "D. No matter enters"],
      ["A. Light supplies energy; carbon dioxide supplies carbon", "B. Light supplies the carbon atoms", "C. Energy and matter are the same input", "D. Plants need no material inputs"],
    ],
    explanation: "Carbon dioxide supplies the carbon in sugars. Light provides energy; water and minerals also contribute, but soil is not the main source of new dry mass.",
  },
  {
    subject: "History", concept: "Evaluating sources", objective: "Distinguish source proximity from reliability and corroboration.",
    labels: ["Primary sources are automatically accurate", "Later accounts are always useless"],
    prompts: ["What makes a diary written during an event a primary source?", "How should a historian evaluate a witness diary alongside a later study?", "What is a useful first step when two accounts disagree?", "A diary contains a mistaken date. What should a historian do?", "A later study cites several contemporary records. How should it be used?"],
    options: [
      ["A. It records a contemporary perspective", "B. It is guaranteed accurate", "C. It has no bias", "D. It includes every perspective"],
      ["A. Examine context and corroborate both", "B. Accept the diary because primary sources are always accurate", "C. Reject the later study because later accounts are always useless", "D. I am not sure"],
      ["A. Compare context and supporting evidence", "B. Trust the older one automatically", "C. Ignore both", "D. Count pages"],
      ["A. Check the date against other evidence", "B. Keep it because diaries cannot be wrong", "C. Treat all primary sources as false", "D. Ignore the question"],
      ["A. Evaluate its evidence and argument", "B. Discard it only because it was written later", "C. Assume every claim is correct", "D. Use its length as proof"],
    ],
    explanation: "Primary and secondary sources both need contextual evaluation and corroboration. Proximity alone does not guarantee accuracy, and later analysis can be useful.",
  },
];
export function questionsFor(f) {
  return f.prompts.map((prompt, i) => ({
    id: `${f.subject.toLowerCase()}-${i}`, stage: i === 0 ? "baseline" : i === 1 ? "immediate" : "delayed",
    prompt, kind: "choice", answer: "A", options: f.options[i], concept: f.concept,
    objective: f.objective, explanation: f.explanation, difficulty: 1, teacherAuthored: true,
    patterns: i === 1 ? { B: f.labels[0], C: f.labels[1] } : {},
    ...(i >= 2 ? { retentionTargets: i === 2 ? [] : [f.labels[i - 3]] } : {}),
  }));
}
