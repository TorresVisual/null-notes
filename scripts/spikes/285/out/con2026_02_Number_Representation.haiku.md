## How to Represent Information? <!-- slide 2 -->

# How to Represent Information?

## Combinational circuits
- A combinational circuit computes a logic function.
- It takes $N$ input wires and calculates $M$ output wires.

## Why an agreement is needed
- To create circuits for all kinds of data, we need an agreement on how to represent information.

## Data types that need a representation
- Numbers
- Text
- Pictures, photos
- Audio
- Video
- Executables

## Al-Chwarizmi and the positional number system <!-- slide 6 -->

# Al-Chwarizmi and the positional number system

- **Al-Chwarizmi** introduced the **positional number system**.

Source: slide 6 (isec.tugraz.at)


## Decimal Numbers <!-- slide 7 -->

## Decimal Numbers

- **Ten symbols:** 0, 1, 2, …, 9
- **Possible values:** With $n$ positions there are $10^n$ possible different values.


## The Positional Number System <!-- slide 8 -->

# The Positional Number System

## Definition
- A positional number system has a base $b$, so it uses $b$ different symbols.
- A number is written as:

$$\ldots \; b^3 \; b^2 \; b^1 \; b^0 \; . \; b^{-1} \; b^{-2} \; b^{-3} \; \ldots$$

## Decimal System (base ten)

| Name | Power of ten |
|---|---|
| Thousands | $10^3$ |
| Hundreds | $10^2$ |
| Tens | $10^1$ |
| Ones | $10^0$ |
| Tenth | $10^{-1}$ |
| Hundredth | $10^{-2}$ |

## Examples

- $2345 = 2 \cdot 10^3 + 3 \cdot 10^2 + 4 \cdot 10^1 + 5 \cdot 10^0$
- $345.67 = 3 \cdot 10^2 + 4 \cdot 10^1 + 5 \cdot 10^0 + 6 \cdot \frac{1}{10} + 7 \cdot \frac{1}{100}$

## Base b = 2 <!-- slide 9 -->

## Base b = 2

### Place values (positions)

| Position | Value |
|---|---|
| $2^{-2}$ | Quarters ($\tfrac{1}{4}$) |
| $2^{-1}$ | Halves ($\tfrac{1}{2}$) |
| $2^{0}$ | Ones ($1$) |
| $2^{1}$ | Twos ($2$) |
| $2^{2}$ | Fours ($4$) |
| $2^{3}$ | Eights ($8$) |
| $\dots$ | $\dots$ |

### Key facts

- **Two symbols:** $0$ and $1$
- **With $n$ positions:** $2^{n}$ possible different values

### Examples

**Integer part:**

$$(1011)_2 = 1 \cdot 2^{3} + 0 \cdot 2^{2} + 1 \cdot 2^{1} + 1 \cdot 2^{0}$$

**Number with fractional part:**

$$(011.01101)_2 = 2 + 1 + \tfrac{1}{4} + \tfrac{1}{8} + \tfrac{1}{32}$$

- The digits $0\,1\,1$ before the point give $2 + 1$.
- The digits after the point are $0\,1\,1\,0\,1$. The $0$ bits contribute nothing, so the remaining terms are $\tfrac{1}{4}$, $\tfrac{1}{8}$ and $\tfrac{1}{32}$.

## Binäre „Zahlen“ mit 4 Bit (sortiert) <!-- slide 10 -->

## Binäre „Zahlen“ mit 4 Bit (sortiert)

- Die Folie zeigt **alle 4-Bit-Codes** (0000 bis 1111).
- Die Codes sind **sortiert** angeordnet und stehen im Kreis.
- Die Reihenfolge im Uhrzeigersinn, beginnend oben bei 0000:

  0000 → 0001 → 0010 → 0011 → 0100 → 0101 → 0110 → 0111 → 1000 → 1001 → 1010 → 1011 → 1100 → 1101 → 1110 → 1111

- Nach 1111 folgt wieder 0000, da die Anordnung geschlossen ist.
- Die Folie gibt die Sortierung über die aufsteigende Reihenfolge der Codes an.

## Interpretation as Unsigned Numbers <!-- slide 11 -->

# Interpretation as Unsigned Numbers

The slide shows 4-bit patterns arranged in a circle, each paired with its unsigned decimal value.

| Bit pattern | Unsigned value |
|---|---|
| $0000$ | $0$ |
| $0001$ | $1$ |
| $0010$ | $2$ |
| $0011$ | $3$ |
| $0100$ | $4$ |
| $0101$ | $5$ |
| $0110$ | $6$ |
| $0111$ | $7$ |
| $1000$ | $8$ |
| $1001$ | $9$ |
| $1010$ | $10$ |
| $1011$ | $11$ |
| $1100$ | $12$ |
| $1101$ | $13$ |
| $1110$ | $14$ |
| $1111$ | $15$ |

Source: isec.tugraz.at, slide 11

## Addition Using Unsigned Numbers <!-- slide 12 -->

# Addition Using Unsigned Numbers

## Idea
- Addition of unsigned numbers is shown on a circular wheel of 4-bit values (0 to 15).
- Each position on the wheel has a binary code and a decimal value, for example 0000 (0), 1000 (8), 1111 (15).
- **Adding 5 means going clockwise by 5 positions.**

## Worked examples

**Example 1: $3 + 5 = ?$**

$$
\begin{array}{r}
0011 \ (3) \\
+\ 0101 \ (5) \\
\hline
1000 \ (8)
\end{array}
$$

**Example 2: $13 + 5 = ?$**

$$
\begin{array}{r}
1101 \ (13) \\
+\ 0101 \ (5) \\
\hline
0010 \ (2)
\end{array}
$$

- On the wheel, moving clockwise past 15 continues at 0.
- Starting at 13 and moving 5 positions clockwise gives 2.

## Abbreviation with Hexadecimal Numbers <!-- slide 13 -->

## Abbreviation with Hexadecimal Numbers

**Example:** The binary number $1111\ 0000\ 0001$ is abbreviated by reading it in groups of 4 bits. Each group maps to one hex digit:

- $1111 \rightarrow$ F
- $0000 \rightarrow$ 0
- $0001 \rightarrow$ 1

**4-bit to hex mapping (from the circle diagram):**

| Binary | Hex | Binary | Hex |
|--------|-----|--------|-----|
| 0000 | 0 | 1000 | 8 |
| 0001 | 1 | 1001 | 9 |
| 0010 | 2 | 1010 | A |
| 0011 | 3 | 1011 | B |
| 0100 | 4 | 1100 | C |
| 0101 | 5 | 1101 | D |
| 0110 | 6 | 1110 | E |
| 0111 | 7 | 1111 | F |

**Key idea:** Every 4 binary digits (one nibble) correspond to exactly one hexadecimal digit, so the binary string is written in a shorter form.

## Translation from Binary to Hexadecimal <!-- slide 14 -->

## Translation from Binary to Hexadecimal

**Example:** the binary number

$$1011110000110101_2$$

translates to the hexadecimal number

$$BC35_{16}$$

**Notations for the hexadecimal value $BC35$:**

- $0xBC35$
- $(BC35)_{16}$
- $16'h\ BC35$ (Verilog-style sized literal)

## Abbreviation with Hexadecimal Numbers <!-- slide 15 -->

## Abbreviation with Hexadecimal Numbers

- Binary values are grouped into 4-bit blocks, and each block is shown as one hexadecimal digit.
- The slide's example is the binary string `1111 0000 0001`, which is written with the hex digits `F`, `0`, `1`.
- The circle on the slide arranges the hex digits 0 to F, each next to its 4-bit pattern:
  - 0 = 0000, 1 = 0001, 2 = 0010, 3 = 0011, 4 = 0100, 5 = 0101, 6 = 0110, 7 = 0111
  - 8 = 1000, 9 = 1001, A = 1010, B = 1011, C = 1100, D = 1101, E = 1110, F = 1111

## Open question

- **How do we represent negative numbers?**

## Counting in the other direction (4-bit codes on a circle) <!-- slide 16 -->

## Counting in the other direction (Slide 16)

**Main idea:** "We could also count the other direction." The slide shows 4-bit binary codes arranged in a circle. Counting upward goes one way around the circle (positive values), and counting downward goes the other way (negative values).

### Diagram reading

| Code | Value on slide |
|------|----------------|
| 0000 | +0 |
| 0001 | +1 |
| 0010 | +2 |
| 0011 | +3 |
| 0100 | +4 |
| 0101 | +5 |
| 0110 | +6 |
| 0111 | +7 |
| 1111 | -1 |
| 1110 | -2 |
| 1101 | -3 |
| 1100 | -4 |
| 1011 | -5 |
| 1010 | -6 |
| 1001 | -7 |
| 1000 | ? (marked with "?" on the slide, no value given) |

### Key points
- Positive direction: $0000 \rightarrow 0111$ (values $+0$ to $+7$).
- Negative direction: $0000 \rightarrow 1001$ (values $-1$ to $-7$), counted the other way around the circle.
- The code $1000$ is marked with "?" on the slide.
- Source: isec.tugraz.at

## Two halves: positive and negative <!-- slide 17 -->

## Two halves: positive and negative

The slide shows 4-bit binary codes arranged in a ring. The ring splits into two halves: the negative values on the left and the positive values on the right. $0000$ sits at the top between them, labelled $+0$.

**Negative half** (left side of the ring):

| Code | Value |
|------|-------|
| $1111$ | $-1$ |
| $1110$ | $-2$ |
| $1101$ | $-3$ |
| $1100$ | $-4$ |
| $1011$ | $-5$ |
| $1010$ | $-6$ |
| $1001$ | $-7$ |
| $1000$ | $-8$ |

**Positive half** (right side of the ring):

| Code | Value |
|------|-------|
| $0000$ | $+0$ |
| $0001$ | $+1$ |
| $0010$ | $+2$ |
| $0011$ | $+3$ |
| $0100$ | $+4$ |
| $0101$ | $+5$ |
| $0110$ | $+6$ |
| $0111$ | $+7$ |

The codes $1000$ to $1111$ represent $-8$ to $-1$, and $0000$ to $0111$ represent $+0$ to $+7$.

## Slide 18: Interesting „side effect“ (MSB als Vorzeichen) <!-- slide 18 -->

## Interesting „side effect“

- Das **most significant bit (MSB)** gibt das **Vorzeichen** an.

## Ringdiagramm (4 Bit)

Die Bitmuster sind im Kreis angeordnet. Die Werte im Diagramm:

| Bitmuster | Wert |
|---|---|
| 1111 | -1 |
| 0000 | +0 |
| 0001 | +1 |
| 0010 | +2 |
| 0011 | +3 |
| 0100 | +4 |
| 0101 | +5 |
| 0110 | +6 |
| 0111 | +7 |
| 1000 | -8 |
| 1001 | -7 |
| 1010 | -6 |
| 1011 | -5 |
| 1100 | -4 |
| 1101 | -3 |
| 1110 | -2 |

## Beobachtungen

- Bitmuster mit MSB = 0 stehen für positive Zahlen (+0 bis +7).
- Bitmuster mit MSB = 1 stehen für negative Zahlen (-1 bis -8).
- Im Kreis geht die Zahlenfolge von **+7 (0111)** direkt zu **-8 (1000)** über.

## Interesting "side effect": the most significant bit (MSB) denotes the sign <!-- slide 19 -->

## Interesting "side effect": the most significant bit (MSB) denotes the sign

**Key point:** The most significant bit (MSB) denotes the sign.

### 4-bit patterns and their values (from the slide)

| Bit pattern | Value | MSB |
|---|---|---|
| 0000 | +0 | 0 |
| 0001 | +1 | 0 |
| 0010 | +2 | 0 |
| 0011 | +3 | 0 |
| 0100 | +4 | 0 |
| 0101 | +5 | 0 |
| 0110 | +6 | 0 |
| 0111 | +7 | 0 |
| 1000 | -8 | 1 |
| 1001 | -7 | 1 |
| 1010 | -6 | 1 |
| 1011 | -5 | 1 |
| 1100 | -4 | 1 |
| 1101 | -3 | 1 |
| 1110 | -2 | 1 |
| 1111 | -1 | 1 |

### Observations

- Patterns with MSB $= 0$ (`0000` to `0111`) represent $0$ to $+7$.
- Patterns with MSB $= 1$ (`1000` to `1111`) represent $-8$ to $-1$.
- The sign can therefore be read directly from the leftmost bit.

## Slide 20: The MSB as a sign indicator (side effect) <!-- slide 20 -->

## Side effect: the most significant bit (MSB) denotes the sign

- The MSB is **not** the sign in the traditional sense.
- The usual representation, a "sign" bit followed by the "magnitude of the number", does **not** apply here.
- The MSB **indicates whether the number is positive or negative**.

## Diagram (bit patterns and values)

- Patterns are arranged on a ring, with values labelled as signed numbers.
- Labelled examples: $1111 \rightarrow -1$, $0000 \rightarrow +0$, $0001 \rightarrow +1$, $0010 \rightarrow +2$, $0011 \rightarrow +3$, $0100 \rightarrow +4$, $0101 \rightarrow +5$ / $+6$.
- The ring is split by the MSB:
  - **MSB is 0**: non-negative values ($+0, +1, +2, \dots$).
  - **MSB is 1**: negative values ($-1, -2, -3, \dots$).
- Pattern $1000$ appears at the bottom of the ring without a label on the slide.

## Key takeaway

- Read the MSB first: $0$ means positive side, $1$ means negative side.
- The remaining bits do not form a separate sign plus magnitude field.
