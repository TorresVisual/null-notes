## How to Represent Information? <!-- slide 2 -->

Combinational circuits compute a logic function that takes $N$ input wires and calculates $M$ output wires.

To create circuits for all kinds of data, we need an agreement on how to represent information. In particular, we need an agreement for:

- Numbers
- Text
- Pictures, photos
- Audio
- Video
- Executables

## The Romans: tally marks and IV <!-- slides 4-5 -->

Roman numerals are introduced by counting matchsticks. The slides show matchstick photos for each count, which are decorative and not drawn here. Each count is matched with a row of vertical tally marks and its Roman numeral:

![Tally marks for I, II, III and IIII](con2026_02_Number_Representation.haiku.diagrams/s4-tally-marks-romans.svg)

- $1$ is written I (one mark).
- $2$ is written II (two marks).
- $3$ is written III (three marks).
- $4$ is written IIII in the first version of the slides ("The Romans").

The second version ("The Romans (ver 2.0)") writes $4$ as **IV** instead of IIII. On that slide the numerals are I, II, III, IV, and IV is shown in red.

## Al-Khwarizmi and the positional number system <!-- slide 6 -->

- Al-Khwarizmi introduced the positional number system.
- Muhammad ibn Musa al-Khwarizmi (Persian: محمد بن موسی خوارزمی; c. 780 – c. 850), Arabized as al-Khwarizmi and formerly Latinized as *Algorithmi*, was a Persian polymath who produced vastly influential works in mathematics, astronomy, and geography.
- Around 820 CE he was appointed as the astronomer and head of the library of the House of Wisdom in Baghdad.
- Photos only: a statue of al-Khwarizmi, a Wikipedia page excerpt, and a manuscript page. None of these is a figure, so they are not redrawn.

## Decimal Numbers <!-- slide 7 -->

- The decimal system uses ten symbols: $0, 1, 2, \ldots, 9$.
- With $n$ positions, there are $10^n$ possible different values.

## The Positional Number System <!-- slide 8 -->

Positional number system with base $b$ (we have $b$ different symbols):

![Positions of a base-b number: ... b^3, b^2, b^1, b^0, then a comma, then b^-1, b^-2, b^-3, ...; a blue arrow labelled "comma" points at the gap between b^0 and b^-1](con2026_02_Number_Representation.haiku.diagrams/s8-positional-number-line.svg)

Decimal system (base is "ten"):

| Position | Value |
|---|---|
| … | … |
| Hundredth | $10^{-2}$ |
| Tenth | $10^{-1}$ |
| Ones (shown in red on the slide) | $10^{0}$ |
| Tens | $10^{1}$ |
| Hundreds | $10^{2}$ |
| Thousands | $10^{3}$ |
| … | … |

In case of the decimal system:

- $2345 = 2\cdot10^{3} + 3\cdot10^{2} + 4\cdot10^{1} + 5\cdot10^{0}$
- $345.67 = 3\cdot100 + 4\cdot10 + 5\cdot1 + 6\cdot\frac{1}{10} + 7\cdot\frac{1}{100}$

## Base b = 2 <!-- slide 9 -->

Base $b = 2$. The place values continue beyond the rows shown (…) in both directions.

| Name | Place value |
|---|---|
| Quarters | $2^{-2}$ |
| Halves | $2^{-1}$ |
| **Ones** (red on the slide) | $2^{0}$ |
| Twos | $2^{1}$ |
| Fours | $2^{2}$ |
| Eights | $2^{3}$ |

- Two symbols: 0, 1
- With $n$ positions: $2^{n}$ possible different values

Examples:

- $(1011)_2 = 1 \cdot 2^{3} + 0 \cdot 2^{2} + 1 \cdot 2^{1} + 1 \cdot 2^{0}$
- $(011.01101)_2 = 2 + 1 + \frac{1}{4} + \frac{1}{8} + \frac{1}{32}$

## Binary numbers with 4 bits (sorted) <!-- slide 10 -->

The 16 four-bit binary "numbers" are arranged on a circle in sorted order. Starting at the top with 0000, the values run clockwise in ascending order: 0001, 0010, 0011, 0100, 0101, 0110, 0111, 1000, 1001, 1010, 1011, 1100, 1101, 1110, 1111. An arrow on the circle near the top-left, just before 0000, shows the clockwise direction. Each value sits on its own tick mark.

![Ring of the 16 four-bit binary values from 0000 to 1111, sorted clockwise from 0000 at the top, with an arrow showing the clockwise direction](con2026_02_Number_Representation.haiku.diagrams/s10-binary-4bit-ring.svg)

## Interpretation as Unsigned Numbers (4-bit ring) <!-- slide 11 -->

The 16 four-bit patterns are arranged around a circle and read clockwise, starting from the top. Each pattern is shown with its unsigned value in red inside the ring:

- 0000 is the value 0 at the top, and 0001 is the value 1 right after it.
- The values increase clockwise: 0010 is 2, 0011 is 3, 0100 is 4, and so on.
- 1000 is the value 8 at the bottom of the circle.
- 1111 is the value 15, the last pattern before 0000 on the circle. The sequence wraps around from 15 back to 0.

The arrow on the ring near 1111 shows the direction of increasing values.

![Ring of the 16 four-bit patterns 0000 to 1111 with their unsigned values 0 to 15, arranged clockwise from the top](con2026_02_Number_Representation.haiku.diagrams/s11-unsigned-ring-4bit.svg)

## Addition Using Unsigned Numbers <!-- slide 12 -->

Unsigned 4-bit numbers can be drawn as a ring of 16 positions, running clockwise from 0000 (0) to 1111 (15). Adding 5 means moving clockwise by 5 positions. The slide shows the ring with binary labels outside it and decimal values inside it in red.

![Ring of 4-bit unsigned values, 0000 (0) to 1111 (15), clockwise, with the note that adding 5 moves clockwise by 5 positions, and the questions 3 + 5 = ? and 13 + 5 = ?](con2026_02_Number_Representation.haiku.diagrams/s12-addition-unsigned-ring.svg)

The slide gives two worked binary additions:

| | Binary | Decimal |
|---|---|---|
| First operand | 0101 | 5 |
| Second operand | 0011 | 3 |
| Sum | 1000 | 8 |

| | Binary | Decimal |
|---|---|---|
| First operand | 1101 | 13 |
| Second operand | 0101 | 5 |
| Sum | 0010 | 2 |

The ring gives the same results: 3 + 5 = 8 and 13 + 5 = 2.

## Abbreviation with Hexadecimal Numbers <!-- slide 13 -->

The slide shows the hexadecimal digits 0 to F placed clockwise around a circle, starting with 0 at the top. Each digit is paired with its 4-bit binary group, from 0000 for 0 up to 1111 for F. An arrow near F points clockwise. Above the circle, the binary number 1111 0000 0001 is written in 4-bit groups, which the ring maps to the hexadecimal digits F, 0 and 1.

![Hexadecimal digits 0 to F on a circle, each labelled with its 4-bit binary group](con2026_02_Number_Representation.haiku.diagrams/s13-hex-binary-ring.svg)

## Translation from Binary to Hexadecimal <!-- slide 14 -->

The slide shows how to convert a binary number to hexadecimal. Split the binary string into groups of four bits, then look up each group in the table below to get one hex digit. The 1-bits are highlighted in yellow in the original table.

**Example:** $1011110000110101_2$ is split into four-bit groups:

- $1011 \rightarrow$ **B** (red on the slide)
- $1100 \rightarrow$ **C** (green on the slide)
- $0011 \rightarrow$ **3** (blue on the slide)
- $0101 \rightarrow$ **5** (purple on the slide)

This gives $\text{BC35}_{16}$.

**Notations shown for the result:** `0xBC35`, `(BC35)_16`, `16'h BC35`

**Binary–hex–decimal lookup table**

| hex | binary | dec |
|---|---|---|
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

Hexadecimal digits 0 to F are shown on a ring, each paired with its 4-bit binary pattern from 0000 to 1111. Going clockwise from the top, the pairs run 0 = 0000, 1 = 0001, and so on up to F = 1111.

The slide then asks: **How do we represent negative numbers?**

![Hexadecimal digits 0–F on a ring, each paired with its 4-bit binary value, with a callout asking how negative numbers are represented](con2026_02_Number_Representation.haiku.diagrams/s15-abbreviation-hexadecimal-ring.svg)

## Slide 16: Counting the other direction <!-- slide 16 -->

The 4-bit patterns are arranged on a circle. Counting clockwise from the top gives the positive values $+0$ (0000) to $+7$ (0111). Counting in the other direction, shown by the red arrow starting at $+0$, gives the negative values $-1$ (1111) down to $-7$ (1001). The pattern 1000 at the bottom is marked with a blue "?".

![Circle of 4-bit patterns with positive values counted clockwise from 0000 and negative values counted from 1111 onward, with a red arrow showing the negative direction and a blue ? at 1000](con2026_02_Number_Representation.haiku.diagrams/s16-counting-other-direction-ring.svg)

## Two halves: positive and negative <!-- slide 17 -->

The 4-bit codes are arranged on a circle. Each position shows a binary code outside the ring and its value inside the ring. The codes run around the circle in order, starting with $0000$ at the top.

A dividing line splits the circle into two halves:

- **Right half, marked $+$ in green:** $0000$ to $0111$ represent $+0$ to $+7$. Here $0000$ is $+0$.
- **Left half, marked $-$ in red:** $1000$ to $1111$ represent $-8$ to $-1$. Here $1111$ is $-1$ and $1000$ is $-8$.

An arrow on the ring, near $1111$ and $0000$, points toward $0000$.

![Ring of 4-bit codes split by a dividing line into a positive half (0000 to 0111, values +0 to +7, green) and a negative half (1000 to 1111, values -8 to -1, red), with an arrow near 1111 and 0000 pointing toward 0000](con2026_02_Number_Representation.haiku.diagrams/s17-two-halves-ring.svg)

## Side effect: the most significant bit denotes the sign <!-- slide 18 -->

An interesting "side effect": the most significant bit (MSB) denotes the sign.

- Codes with MSB $=0$ are the positive values $+0$ to $+7$ (0000 to 0111).
- Codes with MSB $=1$ are the negative values $-1$ to $-8$ (1111 to 1000).

The ring shows all 16 four-bit codes with their values. The left half is marked $-$ (negative) and the right half $+$ (positive). Starting at the top with 0000 ($+0$) and going clockwise, the codes count up $0001 (+1), \dots, 0111 (+7)$, then continue with $1000 (-8), 1001 (-7), \dots, 1111 (-1)$.

![Ring of 4-bit codes: the MSB denotes the sign (0 = positive, 1 = negative)](con2026_02_Number_Representation.haiku.diagrams/s18-sign-bit-ring-4bit.svg)

## The most significant bit (MSB) denotes the sign <!-- slide 19 -->

The slide shows the "interesting side effect" of the most significant bit (MSB): it denotes the sign of the number. The 4-bit codes are arranged on a circle, and the MSB splits the circle into two halves.

- **MSB is 0:** the code is positive (+). The codes 0000 to 0111 stand for +0 to +7.
- **MSB is 1:** the code is negative (−). The codes 1000 to 1111 stand for −8 to −1.

Going around the circle, the codes run 0000 (+0), 0001 (+1), 0010 (+2), up to 0111 (+7), then 1000 (−8), 1001 (−7), up to 1111 (−1), and back to 0000.

![Circle of 4-bit codes split by the MSB into a positive half (MSB 0) and a negative half (MSB 1)](con2026_02_Number_Representation.haiku.diagrams/s19-msb-sign-ring-4bit.svg)

## The most significant bit (MSB) denotes the sign <!-- slide 20 -->

Interesting "side effect": the most significant bit (MSB) denotes the sign.

![4-bit codes on a ring: MSB 0 (right, +) gives +0 to +7, MSB 1 (left, −) gives −1 to −7](con2026_02_Number_Representation.haiku.diagrams/s20-msb-sign-ring.svg)

- Codes with MSB = 0 (marked "MSB is 0", green, "+" side) are read as the values +0, +1, +2, … up to +7.
- Codes with MSB = 1 (marked "MSB is 1", red, "−" side) are read as the values −1, −2, −3, … down to −7. For example, 1111 = −1, 1110 = −2, 1101 = −3, 1100 = −4, 1011 = −5.
- The slide's ring is partly covered by the caption box at the bottom, so the labels for 0110, 0111, 1001, 1010 and the value of 1000 are not visible and are not drawn.

**Important:** the most significant bit is not the sign in the traditional sense. Here, there is not the usual representation as "sign" followed by "magnitude of number". Instead, the most significant bit "indicates" whether the number is positive or negative.
