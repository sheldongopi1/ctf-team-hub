# AI eval set

A fixed list of questions for the hub assistant, with the facts a correct answer must
contain. It checks the answer, not the wording, so the same set works for every adapter.

## How it works

- `questions.json` holds the questions. Each one has:
  - `eventId`: 1 is the live demo event, 2 is the finished one.
  - `mustContain`: facts that must be in the answer.
  - `mustNotContain` (optional): facts that would make the answer wrong.
- The data is the hub's demo data frozen at one moment (10 h 30 min into the live event),
  so the right answers never change. No work timer runs in it: a timer would change other
  answers, so answers from running timers are covered in `RuleBasedAssistantTest`.
- A fact matches without looking at upper or lower case, and only as a whole word or
  number: the fact `6` is found in "6 h free" but not in "36" or "6.5".
- The runner is the JUnit test `AiEvalTest` in the backend. Every question is its own test.

## Run it

Rule-based adapter. This also runs in every normal `./mvnw test` and in CI:

```sh
cd backend
./mvnw test -Dtest=AiEvalTest
```

Ollama adapter, by hand. Ollama must be running with the model pulled:

```sh
cd backend
./mvnw test -Dtest=AiEvalTest -Dai.eval.adapter=ollama -Dai.eval.ollama.model=llama3.2
```

Optional: `-Dai.eval.ollama.url=http://localhost:11434`.

## Read the result

The test prints one line per question and writes the same report, with the full answers of
the failed questions, to `backend/target/ai-eval-report.txt`:

```
PASS  capacity-who          Who still has capacity?
FAIL  score-total           How many points do we have?
        missing: 2800
```

With the Ollama adapter a question also fails when Ollama did not answer and the hub fell
back to the rule-based assistant, because that would test the wrong adapter.

## Measured results

| Date | Adapter | Passed | Note |
|---|---|---|---|
| 25 Dec 2026 | rule-based | 98 of 98 | runs in every test run; 69 questions (notes, summary, plan, attention, one player, estimates, first person, timers, activity log, opposites, solves per day, on track, ended event) were added after the Ollama run |
| 24 Dec 2026 | ollama, `llama3.2:1b`, CPU only, in Docker | 2 of 29 | 12 questions passed the 120 s limit and fell back; 15 were answered wrong |

One run only for Ollama. Run from `backend/`:
`sh ./mvnw -q -B test -Dtest=AiEvalTest -Dai.eval.adapter=ollama -Dai.eval.ollama.model=llama3.2:1b`

## Add a question

Add an object to `questions.json`. Keep facts short (a name or a number), so a correct
answer in other words still passes. A local model is not deterministic, so run it a few
times before trusting a pass or a fail.
