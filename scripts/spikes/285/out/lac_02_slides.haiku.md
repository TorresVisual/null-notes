## Learning Outcomes <!-- slide 3 -->

# Learning Outcomes

After this lecture, students can:

1. Model declarative sentences as formulas in propositional logic.
2. Explain the syntax of propositional logic formulas.
3. Draw the parse tree of a formula in propositional logic.

## Learning Outcomes <!-- slide 4 -->

# Learning Outcomes

After this lecture, students can:

1. Model declarative sentences as formulas in propositional logic.
2. Explain the syntax of propositional logic formulas.
3. Draw the parse tree of a formula in propositional logic.
4. Explain the semantics of propositional logic formulas.
5. Construct a truth table of a formula in propositional logic.
6. Check for validity, satisfiability, semantic entailment, and semantic equivalence using truth tables.

## Summary

- **Modelling:** declarative sentences → formulas in propositional logic
- **Syntax:** explain it; draw parse trees
- **Semantics:** explain it; construct truth tables
- **Truth-table checks:** validity, satisfiability, semantic entailment, semantic equivalence


## Learning Outcomes <!-- slide 5 -->

# Learning Outcomes

After this lecture, students can:

## Modelling and syntax
1. Model declarative sentences as formulas in propositional logic.
2. Explain the syntax of propositional logic formulas.
3. Draw the parse tree of a formula in propositional logic.

## Semantics and truth tables
4. Explain the semantics of propositional logic formulas.
5. Construct a truth table of a formula in propositional logic.
6. Check for validity, satisfiability, semantic entailment, and semantic equivalence using truth tables.

## Application
7. Model problems via propositional logic such that solving the formula provides a solution for the original problem.


## Why are we interested in Logic? <!-- slide 6 -->

# Why are we interested in Logic?

- Logic in CS aims to develop **languages for formulating specifications**.
- These specifications **unambiguously capture desired system behavior**.

**Key point:** Logic provides precise languages so that the behavior a system should have can be stated without ambiguity.

## Why are we interested in Logic? <!-- slide 7 -->

## Why are we interested in Logic?

- Logic in CS aims to develop **languages for formulating specifications**.
- These specifications are meant to **unambiguously capture desired system behavior**.

**Key idea:** Logic provides precise languages so that the behavior a system should have can be stated without ambiguity.

## Why are we interested in Logic? <!-- slide 8 -->

## Why are we interested in Logic?

- Logic in CS aims to develop **languages for formulating specifications** in order to **unambiguously capture desired system behavior**.

### Example of an ambiguous sentence

- "We are looking for teachers of Norwegian and Swedish."
  - *Question:* What is the meaning of this sentence?

### Key takeaway

- Natural language can be ambiguous, so specifications need a precise, unambiguous language.


## Why are we interested in Logic? <!-- slide 9 -->

## Why are we interested in Logic?

- Logic in CS aims to develop **languages for formulating specifications**.
- The purpose of these specification languages is to **unambiguously capture desired system behavior**.

### Ambiguity example

Ambiguous sentence:

> "We are looking for teachers of Norwegian and Swedish."

- Open question: What is the meaning of this sentence?

**Takeaway:** Natural language can be ambiguous. Logic provides languages that avoid this ambiguity when specifying system behavior.

## Why are we interested in Logic? <!-- slide 10 -->

## Why are we interested in Logic?

- Logic in CS aims to develop languages for formulating specifications to unambiguously capture desired system behavior.
- Example of an ambiguous sentence:
  - "The system should give a $grant_1$ or a $grant_2$."
  - Question: What is the meaning of this sentence?

**Diagram (as shown on the slide):** $request_1$ and $request_2$ are inputs to an *Arbiter*, which produces $grant_1$ and $grant_2$ as outputs.

## Why are we interested in Logic? <!-- slide 11 -->

## Why are we interested in Logic?

- Logic in CS aims to develop languages for formulating specifications to unambiguously capture desired system behavior.
- Given a formal specification expressed in logic:
  - Automatically prove that the system satisfies the specification.
  - Techniques for this include:
    - Model checking
    - Theorem proving
    - SMT solving


## Why are we interested in Logic? <!-- slide 12 -->

# Why are we interested in Logic?

**Key point:** With logic, we can prove that an argumentation is valid.

## Example argument

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

## Notes

- The argument has four statements: three premises (1–3) and one conclusion (4), marked by "Therefore".
- Premise 1 is a conditional: if the plane arrives late **and** there are no taxis at the airport, then Alice is late.
- The slide presents this as an example of an argumentation whose validity logic can be used to prove.


## Why are we interested in Logic? <!-- slide 13 -->

## Why are we interested in Logic?

- With logic, we can prove that an argumentation is valid.
- Annotation on slide: *Knowledge that we have.* / *Facts that we know are true.*

### Example argument

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. **Therefore**, there were taxis at the airport.

**Structure:** Statements 1–3 are the premises; statement 4 is the conclusion.

## Why are we interested in Logic? <!-- slide 14 -->

## Why are we interested in Logic?

**Key idea**
- With logic, we can prove that an argumentation is valid.

**Labels on the slide**
- Knowledge that we have.
- Facts that we know are true.

**Example argument**

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

**Task: Deduce new knowledge**
- Prove that sentence 4 follows from sentences 1, 2, and 3.

## Why are we interested in Logic? <!-- slide 15 -->

## Why are we interested in Logic?

- With logic, we can prove that an argumentation is valid.

### Example argument

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. **Therefore**, there were taxis at the airport.

### Open question

- Intuitive Reasoning?

## Why are we interested in Logic? <!-- slide 16 -->

## Why are we interested in Logic?

- With logic, we can **prove that an argumentation is valid**.

### Argument

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. **Therefore**, there were taxis at the airport.

### Intuitive reasoning

- If there were no taxis, Alice would have been late for her appointment, since the plane was delayed.
- However, since she was not late, there must have been available taxis at the airport.

## Why are we interested in Logic? <!-- slide 17 -->

# Why are we interested in Logic?

- With logic, we can prove that an argumentation is valid.

## Example argument

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

## Symbols used

- $planeLate$: The plane arrives late.
- $taxi$: There are taxis at the airport.
- $appLate$: Alice is late for the appointment.


## Why are we interested in Logic? <!-- slide 18 -->

# Why are we interested in Logic?

**Key point:** With logic, we can prove that an argumentation is valid.

## Example argument (natural language)

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

## Symbolic translation

Propositions:

- $planeLate$: The plane arrives late.
- $taxi$: There are taxis at the airport.
- $appLate$: Alice is late for the appointment.

Formalized argument:

1. $planeLate \wedge \neg taxi \rightarrow appLate$
2. $\neg appLate$
3. $planeLate$
4. $taxi$ (conclusion)

Symbols used: $\wedge$ (and), $\neg$ (not), $\rightarrow$ (if … then).


## Why are we interested in Logic? <!-- slide 19 -->

## Why are we interested in Logic?

- With logic, we can prove that an argumentation is valid.

### Example argument

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

### Formalised (as on the slide)

1. $\text{planeLate} \land \neg\text{taxi} \rightarrow \text{appLate}$
2. $\neg\text{appLate}$
3. $\text{planeLate}$
4. $\text{taxi}$

### Open question

- How can we prove that?

### Natural Deduction (next week)

- Defines a fixed set of rewriting rules.
- Creates proofs that can be checked automatically.

## Why are we interested in Logic? <!-- slide 20 -->

# Why are we interested in Logic?

**Key point**

- With logic, we can prove that an argumentation is valid.

**Example argument**

1. If the sun is shining and John has no sunscreen, then John gets a sunburn.
2. John has no sunburn.
3. The sun was shining.
4. Therefore, John had sunscreen with him.
