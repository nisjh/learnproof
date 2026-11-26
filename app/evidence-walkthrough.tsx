import { subjects, questionsFor } from "../tests/fixtures/generic-subjects.mjs";

// Existing fictional QA fixtures only. Native disclosures need no storage or requests.
const biology = subjects[0];
const questions = questionsFor(biology);
const checkOptions = [questions[3], questions[4]];

export function EvidenceWalkthrough() {
  return (
    <details className="evidence-walkthrough">
      <summary>Try a fictional example — no login</summary>
      <div className="evidence-content">
        <div className="eyebrow">FICTIONAL BIOLOGY EXAMPLE · NOTHING IS SAVED</div>
        <h2>Same score. What would you check next?</h2>
        <p>Two fictional learners answered the same single question. Each scored 0 out of 1 (0%). Read their answers, name the possible misunderstanding, then open the next question you would choose for each learner.</p>
        <h3>Question both learners answered</h3>
        <p>{questions[1].prompt}</p>
        <p className="fine">Expected answer: {questions[1].options[0].slice(3)}.</p>
        <div className="evidence-pair">
          {biology.labels.map((label, learner) => (
            <section className="card" key={label} aria-labelledby={`fictional-learner-${learner}`}>
              <h3 id={`fictional-learner-${learner}`}>Fictional learner {learner === 0 ? "A" : "B"}</h3>
              <p><strong>Score: 0 / 1 (0%)</strong></p>
              <p>Selected response:</p>
              <blockquote>{questions[1].options[learner + 1].slice(3)}</blockquote>
              <h4>Which question would you ask next?</h4>
              <p className="fine">Open a question to compare it with this response evidence.</p>
              {checkOptions.map((question, option) => (
                <details className="evidence-choice" key={question.id}>
                  <summary>{question.prompt}</summary>
                  <p><strong>{option === learner ? "Matches this response evidence." : "Checks a different idea."}</strong> {option === learner
                    ? `The selected answer suggests “${label}”. This question checks that specific idea.`
                    : `This question targets “${biology.labels[option]}”. The other question more directly checks the idea in this learner’s selected answer.`}</p>
                  <p>Expected response: {question.options[0].slice(3)}.</p>
                </details>
              ))}
            </section>
          ))}
        </div>
        <p><strong>A signal to investigate, not a diagnosis.</strong> One selected answer cannot establish what a learner believes. Ask them to explain their reasoning; an uncertain or unmapped answer needs a shared check rather than a guessed label.</p>
        <details className="evidence-choice">
          <summary>See the shared check for uncertain evidence</summary>
          <p>{questions[2].prompt}</p>
          <p>Expected response: {questions[2].options[0].slice(3)}.</p>
        </details>
        <p className="fine">This is a fictional illustration, not measured learning impact. Choices stay on this page and reset on reload. Continue below to draft your own check.</p>
      </div>
    </details>
  );
}
