## How to Represent Information? <!-- slide 2 -->

Combinational circuits allow to compute a logic function that takes $N$ input wires and that calculates $M$ output wires.

In order to create circuits for all kinds of data, we need to agree how to represent information. In particular, we need an agreement for:

- Numbers
- Text
- Pictures, photos
- Audio
- Video
- Executables

## Slide 3: Matchsticks <!-- slide 3 -->

The slide shows four groups of matchsticks with blue heads, from left to right containing one, two, three and four matches.

![Four groups of blue-tipped matchsticks containing one, two, three and four matches](con2026_02_Number_Representation.haiku.diagrams/matchsticks-groups.svg)

## Roman numerals with matchsticks <!-- slides 4-5 -->

Each matchstick stands for one unit, and a group of matchsticks is written as the same number of marks, one for each stick:

- one matchstick: I
- two matchsticks: II
- three matchsticks: III
- four matchsticks: IIII (first version of the slide)

![Matchstick groups of one to four, each with its tally bars underneath](con2026_02_Number_Representation.haiku.diagrams/romans-matchsticks-tally.svg)

The revised version (ver 2.0) writes four as IV, shown in red, instead of IIII. The other numerals stay the same: I, II, III.

![Matchstick groups of one to four with Roman numerals I, II, III and IV, where IV is in red](con2026_02_Number_Representation.haiku.diagrams/romans-matchsticks-numerals-v2.svg)

## Al-Khwarizmi and the positional number system <!-- slide 6 -->

**Al-Chwarizmi introduced the positional number system.**

![Slide layout: a blue callout box reading "Al-Chwarizmi introduced the positional number system" points to a photo of the statue of Muhammad ibn Musa al-Khwarizmi, and a manuscript page is shown on the right](con2026_02_Number_Representation.haiku.diagrams/slide6-callout-layout.svg)

The slide also reproduces an excerpt from Wikipedia, "From Wikipedia, the free encyclopedia":

> **Muḥammad ibn Mūsā al-Khwārizmī** (Persian: محمد بن موسی خوارزمی Muhammad Khwarizmi; c. 780 – c. 850), Arabized as al-Khwarizmi and formerly Latinized as *Algorithmi*, was a Persian polymath who produced vastly influential works in mathematics, astronomy, and geography. Around 820 CE he was appointed as the astronomer and head of the library of the House of Wisdom in Baghdad.

Other lines on the slide: "*al-Khwarizmi*" redirects here. For other uses, see *al-Khwarizmi (disambiguation)*.

Source given on the slide: isec.tugraz.at

## Decimal Numbers <!-- slide 7 -->

- The decimal system uses ten symbols: $0, 1, 2, \ldots, 9$
- With $n$ positions, there are $10^{n}$ possible different values.

## Positional Number System <!-- slide 8 -->

Positional number system with base $b$ (we have $b$ different symbols):

- $\ldots\, b^3 \quad b^2 \quad b^1 \quad b^0 \,.\, b^{-1} \quad b^{-2} \quad b^{-3} \ldots$

![Positional number system: powers of b with the comma between b^0 and b^{-1}](con2026_02_Number_Representation.haiku.diagrams/positional-number-system-comma.svg)

**Decimal system (base is "ten"):**

| Position | Value |
|---|---|
| ... | ... |
| Hundredth | $10^{-2}$ |
| Tenth | $10^{-1}$ |
| Ones | $10^{0}$ |
| Tens | $10^{1}$ |
| Hundreds | $10^{2}$ |
| Thousands | $10^{3}$ |
| ... | ... |

In the case of the decimal system:

- $2345 = 2 \cdot 10^3 + 3 \cdot 10^2 + 4 \cdot 10^1 + 5 \cdot 10^0 \ldots$
- $345.67 = 3 \cdot 100 + 4 \cdot 10 + 5 \cdot 1 + 6 \cdot \frac{1}{10} + 7 \cdot \frac{1}{100}$

## Base b = 2 <!-- slide 9 -->

Base $b = 2$

In base 2, each position is a power of 2. Positions to the right of the ones position use negative exponents.

| Position name | Power of 2 |
|---|---|
| … | … |
| Quarters | $2^{-2}$ |
| Halves | $2^{-1}$ |
| **Ones** | **$2^{0}$** |
| Twos | $2^{1}$ |
| Fours | $2^{2}$ |
| Eights | $2^{3}$ |
| … | … |

- Two symbols: 0, 1
- With $n$ positions: $2^n$ possible different values

Examples:

- $(1011)_2 = 1 \cdot 2^3 + 0 \cdot 2^2 + 1 \cdot 2^1 + 1 \cdot 2^0$
- $(011.01101)_2 = 2 + 1 + \frac{1}{4} + \frac{1}{8} + \frac{1}{32}$

## Binary „numbers“ with 4 bits (sorted) <!-- slide 10 -->

The 16 four-bit binary "numbers" are arranged sorted on a circle. Starting at the top with 0000, the values run clockwise in order: 0000, 0001, 0010, 0011, 0100, 0101, 0110, 0111, 1000, 1001, 1010, 1011, 1100, 1101, 1110, 1111. The arrow between 1111 and 0000 shows that 1111 is followed by 0000 on the circle.

![Ring of the 16 four-bit binary numbers sorted clockwise from 0000 at the top to 1111, with an arrow from 1111 back to 0000](con2026_02_Number_Representation.haiku.diagrams/four-bit-binary-ring.svg)

## Unsigned 4-bit ring <!-- slide 11 -->

![Ring of 4-bit patterns 0000 to 1111 (black, outside) with their unsigned decimal values 0 to 15 (red, inside)](con2026_02_Number_Representation.haiku.diagrams/unsigned-ring.svg)

The black outer labels are the 4-bit patterns 0000 to 1111, placed clockwise from the top. The red inner labels give the value of each pattern read as an unsigned number, from 0 to 15. An arrow on the ring near 15 points in the direction of increasing values.

## Addition Using Unsigned Numbers <!-- slide 12 -->

Questions on the slide:

- $3 + 5 = ?$
- $13 + 5 = ?$

Adding 5 is going clockwise by 5 positions.

![Unsigned 4-bit values arranged on a ring: 0000 at the top, binary labels in black outside the ring, decimal values 0 to 15 in red inside it, numbered clockwise. Adding 5 means moving clockwise by 5 positions.](con2026_02_Number_Representation.haiku.diagrams/ring-addition.svg)

Binary addition of $0101 + 0011$:

```
0 1 0 1    (5)
0 0 1 1    (3)
---------
1 0 0 0    (8)
```

Binary addition of $1101 + 0101$:

```
1 1 0 1    (13)
0 1 0 1    (5)
---------
0 0 1 0    (2)
```

## Hexadecimal digits and their 4-bit binary values <!-- slide 13 -->

The slide shows the hexadecimal digits 0 to F arranged on a circle, each paired with its 4-bit binary value. Going clockwise from 0 (0000), the digits and their binary values run in order up to F (1111), and the arrow near F marks this direction. Each hexadecimal digit therefore abbreviates a group of four binary digits.

![Hexadecimal digits 0 to F on a circle, each with its 4-bit binary equivalent, running clockwise from 0 = 0000 to F = 1111](con2026_02_Number_Representation.haiku.diagrams/hex-binary-circle.svg)

## Translation from Binary to Hexadecimal <!-- slide 14 -->

Binary number $1011\,1100\,0011\,0101$ (shown as `1011110000110101`, with the digits colored in groups of four: red, green, blue, purple) is translated to hexadecimal by mapping each group of four bits to one hex digit:

- $1011 \rightarrow$ **B** (red)
- $1100 \rightarrow$ **C** (green)
- $0011 \rightarrow$ **3** (blue)
- $0101 \rightarrow$ **5** (purple)

The result is written in the following notations:

- $0xBC35$
- $(BC35)_{16}$
- `16'h BC35`

Conversion table (hex, binary, decimal):

| hex | binary | dec |
|-----|--------|-----|
| 0 | 0000 | 00 |
| 1 | 0001 | 01 |
| 2 | 0010 | 02 |
| 3 | 0011 | 03 |
| 4 | 0100 | 04 |
| 5 | 0101 | 05 |
| 6 | 0110 | 06 |
| 7 | 0111 | 07 |
| 8 | 1000 | 08 |
| 9 | 1001 | 09 |
| A | 1010 | 10 |
| B | 1011 | 11 |
| C | 1100 | 12 |
| D | 1101 | 13 |
| E | 1110 | 14 |
| F | 1111 | 15 |

## Abbreviation with Hexadecimal Numbers <!-- slide 15 -->

Sixteen positions around a circle, going clockwise from the top. Each position pairs a hexadecimal digit (blue, inside the circle) with a 4-bit binary code (black, outside). The hex digits run $0$ to $9$, then $A$ to $F$, and the binary codes run from $0000$ to $1111$.

![Hexadecimal digits 0 to F on a circle, each paired with its 4-bit binary code from 0000 to 1111](con2026_02_Number_Representation.haiku.diagrams/hex-binary-circle.svg)

The slide poses the question: **How do we represent negative numbers?**

## Counting the other direction on the 4-bit ring <!-- slide 16 -->

The slide shows 16 four-bit codes on a ring. Starting at $+0$ (0000), a red arrow shows counting in the other direction, so the negative values fall on the codes on the left side of the ring.

![Ring of 4-bit codes with positive values in green, negative values in red, and a blue question mark at 1000](con2026_02_Number_Representation.haiku.diagrams/ring-counting-other-direction.svg)

- The positive values $+0$ to $+7$ are shown in green on the codes 0000 to 0111.
- Counting the other direction from $+0$ gives the negative values in red: $-1 = 1111$, $-2 = 1110$, $-3 = 1101$, $-4 = 1100$, $-5 = 1011$, $-6 = 1010$, $-7 = 1001$.
- The code 1000 is marked with a blue "?", and the slide gives no value for it.

## Positive and negative halves of the 4-bit ring <!-- slide 17 -->

The slide shows the 4-bit binary patterns arranged on a circle, split by a dividing line into a positive half (green, marked with +) and a negative half (red, marked with -).

![Circle of 4-bit patterns 0000 to 1111 split into a green positive half (+0 to +7) and a red negative half (-8 to -1)](con2026_02_Number_Representation.haiku.diagrams/two-halves-ring.svg)

- Positive half: 0000 (+0) through 0111 (+7), on the right of the dividing line.
- Negative half: 1000 (-8) through 1111 (-1), on the left of the dividing line.
- An arrow on the circle runs from 1110 (-2) towards 0000 (+0).

## Interesting "side effect": the most significant bit denotes the sign <!-- slide 18 -->

The most significant bit (MSB) denotes the sign. In the 4-bit ring, patterns with MSB $0$ (right half, green) represent $+0$ to $+7$ (from $0000$ to $0111$), and patterns with MSB $1$ (left half, red) represent $-1$ to $-8$ (from $1111$ down to $1000$).

![Ring of 4-bit binary patterns with their decimal values; the MSB marks the sign, with a dividing line between the + half and the - half](con2026_02_Number_Representation.haiku.diagrams/msb-sign-ring.svg)

## Side effect: the MSB denotes the sign <!-- slide 19 -->

Interesting „side effect“: the most significant bit (MSB) denotes the sign.

![4-bit numbers on a ring: MSB 0 marks the + side with +0 to +7, MSB 1 marks the − side with −8 to −1](con2026_02_Number_Representation.haiku.diagrams/msb-sign-ring.svg)

- MSB is 0: the + side (0000 to 0111 = +0 to +7)
- MSB is 1: the − side (1000 to 1111 = −8 to −1)

## Side effect: the MSB denotes the sign <!-- slide 20 -->

An interesting "side effect": the most significant bit (MSB) denotes the sign.

Numbers with MSB 0 are positive (+0 to +7, codes 0000 to 0111). Numbers with MSB 1 are negative (-1 to -8, codes 1111 down to 1000). The figure shows this as a ring of 4-bit patterns.

![Ring of 4-bit patterns: MSB 0 is positive, MSB 1 is negative](con2026_02_Number_Representation.haiku.diagrams/side-effect-msb-sign-ring.svg)

**Important:** The most significant bit is not the sign in the traditional sense. Here, we do not have the usual representation as "sign" followed by "magnitude of number". However, the most significant bit "indicates" whether the number is positive or negative.
