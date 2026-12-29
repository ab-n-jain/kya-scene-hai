import { Answers, prompts, Questions as Asked } from "./event";
// The host's optional questions, as shown in the RSVP form.
export default function Questions({
  questions,
  answers,
  change,
  declined = false,
}: {
  questions: Asked;
  answers: Answers;
  change: (answers: Answers) => void;
  declined?: boolean;
}) {
  return (
    <>
      {(["food", "drink"] as const).map((key) => {
        const { on, options } = questions[key];
        const shown = options.filter((o) => o.trim());
        if (!on || declined || !shown.length) return null;
        const picked = answers[key] || [];
        return (
          <div role="group" aria-label={prompts[key]} key={key}>
            <div className="question">
              {prompts[key]}
              {key === "drink" && <small>Pick any</small>}
            </div>
            <div className="chips">
              {shown.map((option) => {
                const active = picked.includes(option);
                return (
                  <button
                    type="button"
                    key={option}
                    aria-pressed={active}
                    onClick={() =>
                      change({
                        ...answers,
                        [key]: active
                          ? picked.filter((p) => p !== option)
                          : key === "food"
                            ? [option]
                            : [...picked, option],
                      })
                    }
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {(["diet", "song", "note"] as const).map(
        (key) =>
          questions[key].on &&
          (key === "note" || !declined) && (
            <label key={key}>
              {prompts[key]} (optional)
              {key === "note" ? (
                <textarea
                  rows={2}
                  maxLength={500}
                  value={answers.note || ""}
                  onChange={(e) => change({ ...answers, note: e.target.value })}
                />
              ) : (
                <input
                  autoComplete="off"
                  maxLength={200}
                  value={answers[key] || ""}
                  onChange={(e) =>
                    change({ ...answers, [key]: e.target.value })
                  }
                />
              )}
            </label>
          ),
      )}
    </>
  );
}
