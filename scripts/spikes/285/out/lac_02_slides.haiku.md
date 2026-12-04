## Why are we interested in Logic? <!-- slides 6-11 -->

Logic in CS aims to develop **languages** for formulating **specifications** to **unambiguously** capture desired system behavior.

Given a **formal specification** expressed in logic, we can automatically **prove** that a system satisfies the specification, using techniques such as model checking, theorem proving and SMT solving.

**Why ambiguity matters:** natural language can be ambiguous. Example sentence: "We are looking for teachers of Norwegian and Swedish." The question is what the meaning of this sentence is.

- Interpretation 1 (shown as two teachers): one teacher of Norwegian and one teacher of Swedish.
- Interpretation 2 (shown as two teachers): each teacher teaches both Norwegian and Swedish.

**Hardware-style example:** "The system should give a $grant_1$ or a $grant_2$." What is the meaning of this sentence? The slide shows an arbiter with inputs $request_1$ and $request_2$ and outputs $grant_1$ and $grant_2$:

![Arbiter block diagram: request1 and request2 enter the Arbiter block, which outputs grant1 and grant2](lac_02_slides.haiku.diagrams/s6-arbiter-block-diagram.svg)

*Note: the thinking figure and the flag and teacher pictures on these slides are clip art and decorative illustrations, so they are not redrawn; the two teacher interpretations are described in text above.*

## Why are we interested in Logic? <!-- slides 12-17 -->

With logic, we can prove that an argumentation is valid.

Example argument:

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

Sentences 1, 2 and 3 are the knowledge we have: facts that we know are true. Sentence 4 is new knowledge that we want to deduce, so the task is to prove that sentence 4 follows from sentences 1, 2 and 3.

**Intuitive reasoning**

- If there were no taxis, Alice would have been late for her appointment, since the plane was delayed.
- However, since she was not late, there must have been available taxis at the airport.

**Symbols used for the formal version**

- $planeLate$: the plane arrives late.
- $taxi$: there are taxis at the airport.
- $appLate$: Alice is late for the appointment.

A clip-art figure of a thinking person (with a question mark) appears on one slide as decoration; it is not a figure.

## Why are we interested in Logic? <!-- slides 18-20 -->

Logic lets us prove that an argumentation is valid.

## Example 1: plane, taxis and Alice (slides 18–19)

**Argument in words:**

1. If the plane arrives late and there are no taxis at the airport, then Alice is late for her appointment.
2. Alice is not late for her appointment.
3. The plane did arrive late.
4. Therefore, there were taxis at the airport.

**Symbolisation:**

- $planeLate$: the plane arrives late.
- $taxi$: there are taxis at the airport.
- $appLate$: Alice is late for the appointment.

**Formalised argument:**

1. $planeLate \land \neg taxi \rightarrow appLate$
2. $\neg appLate$
3. $planeLate$
4. $taxi$ (conclusion)

**How can we prove this?** The slide points to natural deduction, which is covered next week. It:

- defines a fixed set of rewriting rules;
- creates proofs that can be checked automatically.

*Slide 19 has a decorative notepad graphic behind the "How can we prove that?" box.*

## Example 2: sunscreen and sunburn (slide 20)

**Argument in words:**

1. If the sun is shining and John has no sunscreen, then John gets a sunburn.
2. John has no sunburn.
3. The sun was shining.
4. Therefore, John had sunscreen with him.
