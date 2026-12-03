## Logic and Computability – Lecture 1: Propositional Logic <!-- slide 1 -->

**Course:** Logic and Computability
**Lecture:** 1
**Topic:** Propositional Logic
**Lecturer:** Bettina Könighofer (bettina.koenighofer@isec.at)

*Image source: https://xkcd.com/2497/*

The slide's image shows a comic-style chart titled "Common Logic Gate Symbols" with twelve invented gate symbols in three rows of four: AND Gate, OR Gate, NOT Gate, NOR Gate; XOR Gate, NAND Gate, NORX Gate, GAND Gate; XAND Gort, NORG XORT, ANDORX GANT, NORXNDOR GORGONAX.

## Why are we interested in Logic? <!-- slides 6-11 -->

**Logic in CS** aims to develop *languages* for formulating *specifications* to **unambiguously** capture desired system behavior.

### Ambiguous natural language

Ambiguous sentences show why a precise language is needed:

- "We are looking for teachers of Norwegian and Swedish."
  - What is the meaning of this sentence?

The slide illustrates the sentence with two numbered pictures:

- **Panel 1:** two teachers. One holds a Norwegian flag and the other holds a Swedish flag.
- **Panel 2:** four teachers, each shown with a Norwegian flag and a Swedish flag stacked together.

Both panels are labelled (1 and 2) so that the two possible readings of the sentence can be compared.

### Ambiguous specification

- "The system should give a $grant_1$ or a $grant_2$."
  - What is the meaning of this sentence?

The accompanying figure is an arbiter with two request inputs and two grant outputs:

```mermaid
flowchart LR
    request1 --> Arbiter
    request2 --> Arbiter
    Arbiter --> grant1
    Arbiter --> grant2
```

### Formal specifications

Given a **formal specification** expressed in logic, one can:

- automatically **prove** that the system satisfies the specification;
- use techniques such as model checking, theorem proving, and SMT solving.

## Logic and valid argumentation <!-- slides 12-17 -->

**Why logic?** With logic, we can prove that an argumentation is valid.

**Example argument**

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.

---

4. Therefore, there were taxis at the airport.

On the slide, a horizontal rule separates premises 1–3 from conclusion 4. The keywords *If*, *and*, *then*, *not*, *Therefore*, *no* and the phrases *plane did arrive late* and *were taxis* are highlighted in colour.

**Annotations on the argument**

- A yellow outline encloses premises 1–3, with an arrow pointing to it labelled: "Knowledge that we have. Facts that we know are true."
- A blue outline encloses conclusion 4, with an arrow pointing to it from the label: "Deduce new knowledge: Prove that sentence 4 follows from the sentences 1, 2, and 3."

**Intuitive reasoning**

- If there were no taxis, Alice would have been late for her appointment since the plane was delayed.
- However, since she was not late, there must have been available taxis at the airport.

**Symbolic notation**

- $planeLate$: The plane arrives late.
- $taxi$: There are taxis at the airport.
- $appLate$: Alice is late for the appointment.

## Logic: proving that an argument is valid <!-- slides 18-20 -->

With logic, we can prove that an argumentation is valid.

**Example 1: plane, taxis and Alice**

An argument with three premises and a conclusion:

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

On the slide, a horizontal line separates premises 1–3 from the conclusion 4.

Symbolisation used on the slide:

- $planeLate$: the plane arrives late.
- $taxi$: there are taxis at the airport.
- $appLate$: Alice is late for the appointment.

The same argument in formal notation (a horizontal line separates premises 1–3 from conclusion 4):

1. $(planeLate \land \neg taxi) \rightarrow appLate$
2. $\neg appLate$
3. $planeLate$
4. $taxi$

**How can we prove that?**

The slide poses the question "How can we prove that?" and gives these points:

- Natural Deduction, to be covered next week
- Defines a fixed set of rewriting rules
- Creates proofs that can be checked automatically

**Example 2: sunscreen and sunburn**

1. If the sun is shining and John has no sunscreen, then John gets a sunburn.
2. John has no sunburn.
3. The sun was shining.
4. Therefore, John had sunscreen with him.

No symbolisation is given for this example on the slide.
