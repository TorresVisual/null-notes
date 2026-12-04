## Why are we interested in Logic? <!-- slides 6-11 -->

Logic in computer science aims to develop *languages* for formulating *specifications* to **unambiguously** capture desired system behavior.

Example of **ambiguous** sentences:

- "We are looking for teachers of Norwegian and Swedish."
  - What is the meaning of this sentence?

![Person thinking, with a question mark](lac_02_slides.haiku.diagrams/thinking-person.svg)

The sentence is shown two ways, labelled 1 and 2. In panel 1, one teacher carries the Norwegian flag and another teacher carries the Swedish flag. In panel 2, two teachers each carry both the Norwegian and the Swedish flag.

![Two pictured readings of the teachers sentence, labelled 1 and 2](lac_02_slides.haiku.diagrams/teachers-norwegian-swedish.svg)

Example of **ambiguous** sentences:

- "The system should give a $grant_1$ or a $grant_2$."
  - What is the meaning of this sentence?

The arbiter maps two requests to two grants:

```mermaid
flowchart LR
    request1 --> Arbiter
    request2 --> Arbiter
    Arbiter --> grant1
    Arbiter --> grant2
```

Logic in computer science aims to develop *languages* for formulating *specifications* to **unambiguously** capture desired system behavior.

Given a *formal specification* expressed in logic:

- Automatically *prove* that the system *satisfies specification*
- Use techniques like model checking, theorem proving, SMT solving…

## Why are we interested in Logic? <!-- slides 12-17 -->

Logic lets us prove that an argumentation is valid.

**Example argument**

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.

A horizontal line separates the premises from the conclusion.

4. Therefore, there were taxis at the airport.

**Knowledge and deduction**

- Sentences 1–3 are the knowledge we have: facts that we know are true.
- Sentence 4 is new knowledge that we want to deduce. The task is to prove that sentence 4 follows from sentences 1, 2, and 3.

**Symbols**

- $planeLate$: the plane arrives late.
- $taxi$: there are taxis at the airport.
- $appLate$: Alice is late for the appointment.

**Intuitive reasoning**

- If there were no taxis, Alice would have been late for her appointment, since the plane was delayed.
- However, since she was not late, there must have been available taxis at the airport.

## Why are we interested in Logic? <!-- slides 18-20 -->

With logic, we can prove that an argumentation is valid.

**Example 1 (plane and Alice)**

Natural-language argument:

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.

Conclusion (line 4, "Therefore"): there were taxis at the airport.

Symbol definitions:

| Symbol | Meaning |
|---|---|
| $planeLate$ | The plane arrives late. |
| $taxi$ | There are taxis at the airport. |
| $appLate$ | Alice is late for the appointment. |

Formalised argument:

1. $(planeLate \wedge \neg taxi) \rightarrow appLate$
2. $\neg appLate$
3. $planeLate$

---

4. $taxi$

**How can we prove that?**

- Natural Deduction, covered next week.
- It defines a fixed set of rewriting rules.
- It creates proofs that can be checked automatically.

**Example 2 (sun and sunscreen)**

1. If the sun is shining and John has no sunscreen, then John gets a sunburn.
2. John has no sunburn.
3. The sun was shining.

Conclusion (line 4, "Therefore"): John had sunscreen with him.
