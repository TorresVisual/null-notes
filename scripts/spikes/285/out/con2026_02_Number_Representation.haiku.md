## How to Represent Information? <!-- slide 2 -->

Combinational circuits allow to compute a logic function that takes $N$ input wires and that calculates $M$ output wires.

In order to create circuits for all kinds of data, we need to agree how to represent information. In particular, we need an agreement for:

- Numbers
- Text
- Pictures, photos
- Audio
- Video
- Executables

## Slide 3 <!-- slide 3 -->

The slide has no text beyond the site label "isec.tugraz.at" in the top-right corner and the slide number "3" in the bottom-right corner. The body consists of four photographs of wooden matchsticks with blue heads, placed on a white background from left to right:

- Group 1: 1 matchstick.
- Group 2: 2 matchsticks, lying at a slight angle to each other.
- Group 3: 3 matchsticks, arranged side by side.
- Group 4: 4 matchsticks, bunched closely together.

The groups increase in count from left to right (1, 2, 3, 4). The slide gives no caption, label or explanation of what the groups represent.

## Roman numerals counted with matchsticks <!-- slides 4-5 -->

Roman numerals are introduced by counting matchsticks. Each group of matchsticks is paired with a written numeral.

**Version 1 (slide 4)**

Four photographed groups of matchsticks sit above four rows of black vertical bars, one row per group:

- 1 matchstick, written as `I`
- 2 matchsticks, written as `II`
- 3 matchsticks, written as `III`
- 4 matchsticks, written as `IIII`

The fourth numeral on this slide is written `IIII`, not `IV`.

**Version 2.0 (slide 5)**

The same four matchstick groups appear, now with Roman numerals below them:

- 1 matchstick: `I`
- 2 matchsticks: `II`
- 3 matchsticks: `III`
- 4 matchsticks: `IV`

The `IV` is set in red, which marks it as the changed symbol compared with version 1.

## Al-Chwarizmi and the positional number system <!-- slide 6 -->

Al-Chwarizmi introduced the **positional number system**.

The slide shows a statue of Muhammad ibn Musa al-Khwarizmi holding an astrolabe, with a callout pointing to him that reads "Al-Chwarizmi introduced the **positional number system**". To the right is a page of Arabic manuscript text, with the title "كتاب الجبر والمقابلة" (Kitab al-jabr wa'l-muqabala) at the top. Below the statue is an excerpt from Wikipedia:

- Muhammad ibn Musa al-Khwarizmi (Persian: محمد بن موسی خوارزمی; c. 780 – c. 850), Arabized as al-Khwarizmi and formerly Latinized as Algorithmi, was a Persian polymath who produced vastly influential works in mathematics, astronomy, and geography.
- Around 820 CE he was appointed as the astronomer and head of the library of the House of Wisdom in Baghdad.

## Decimal Numbers <!-- slide 7 -->

- The decimal system uses ten symbols: $0, 1, 2, \ldots, 9$.
- With $n$ positions, there are $10^n$ possible different values.

## Positional Number System <!-- slide 8 -->

## Positional number system

A positional number system has base $b$, which means there are $b$ different symbols.

Digit positions are written as powers of $b$, with a comma (radix point) between the $b^0$ and $b^{-1}$ positions:

$$\dots\ b^{3}\quad b^{2}\quad b^{1}\quad b^{0}\ ,\ b^{-1}\quad b^{-2}\quad b^{-3}\ \dots$$

A blue arrow labelled "comma" points up to the gap between the $b^0$ and $b^{-1}$ positions.

### Decimal system (base ten)

| Position name | Power of 10 |
|---|---|
| ... | ... |
| Hundredth | $10^{-2}$ |
| Tenth | $10^{-1}$ |
| Ones (highlighted in red) | $10^{0}$ |
| Tens | $10^{1}$ |
| Hundreds | $10^{2}$ |
| Thousands | $10^{3}$ |
| ... | ... |

### Examples in the decimal system

Integer part:

$$2345 = 2\cdot 10^{3} + 3\cdot 10^{2} + 4\cdot 10^{1} + 5\cdot 10^{0}$$

Fractional part:

$$345.67 = 3\cdot 100 + 4\cdot 10 + 5\cdot 1 + 6\cdot \frac{1}{10} + 7\cdot \frac{1}{100}$$

## Base b = 2 <!-- slide 9 -->

Base $b = 2$ uses the two symbols $0$ and $1$. Each position is a power of 2, and positions to the right of the binary point have negative exponents.

| Name | Value |
|---|---|
| … | … |
| Quarters | $2^{-2}$ |
| Halves | $2^{-1}$ |
| **Ones** (red on the slide) | $2^{0}$ |
| Twos | $2^{1}$ |
| Fours | $2^{2}$ |
| Eights | $2^{3}$ |
| … | … |

- With $n$ positions there are $2^{n}$ possible different values.

**Examples**

- $(1011)_2 = 1 \cdot 2^3 + 0 \cdot 2^2 + 1 \cdot 2^1 + 1 \cdot 2^0$
- $(011.01101)_2 = 2 + 1 + \tfrac{1}{4} + \tfrac{1}{8} + \tfrac{1}{32}$

## Binary "numbers" with 4 bits (sorted) <!-- slide 10 -->

The 16 four-bit binary patterns are placed on a circle in sorted order. 0000 sits at the top (12 o'clock), and the sequence runs clockwise up to 1111, which is directly before 0000. The arrowhead near 1111 shows this clockwise direction.

```mermaid
flowchart LR
    B0000["0000"] --> B0001["0001"]
    B0001 --> B0010["0010"]
    B0010 --> B0011["0011"]
    B0011 --> B0100["0100"]
    B0100 --> B0101["0101"]
    B0101 --> B0110["0110"]
    B0110 --> B0111["0111"]
    B0111 --> B1000["1000"]
    B1000 --> B1001["1001"]
    B1001 --> B1010["1010"]
    B1010 --> B1011["1011"]
    B1011 --> B1100["1100"]
    B1100 --> B1101["1101"]
    B1101 --> B1110["1110"]
    B1110 --> B1111["1111"]
    B1111 --> B0000
```

## Interpretation as Unsigned Numbers <!-- slide 11 -->

The 4-bit patterns are arranged on a circle of 16 positions, each labelled with its binary pattern (black) and its unsigned decimal value (red). Starting at the top (12 o'clock) with $0000$ and value $0$, the values increase clockwise: $0001 \to 1$, $0010 \to 2$, and so on up to $1111 \to 15$, which sits just counter-clockwise of the top. The arc arrow next to $1110 / 15$ points in the clockwise direction. After $1111$ (value $15$) the sequence wraps back to $0000$ (value $0$).

```mermaid
flowchart LR
    n0["0000<br/>0"] --> n1["0001<br/>1"]
    n1 --> n2["0010<br/>2"]
    n2 --> n3["0011<br/>3"]
    n3 --> n4["0100<br/>4"]
    n4 --> n5["0101<br/>5"]
    n5 --> n6["0110<br/>6"]
    n6 --> n7["0111<br/>7"]
    n7 --> n8["1000<br/>8"]
    n8 --> n9["1001<br/>9"]
    n9 --> n10["1010<br/>10"]
    n10 --> n11["1011<br/>11"]
    n11 --> n12["1100<br/>12"]
    n12 --> n13["1101<br/>13"]
    n13 --> n14["1110<br/>14"]
    n14 --> n15["1111<br/>15"]
    n15 --> n0
```

## Addition Using Unsigned Numbers <!-- slide 12 -->

Unsigned 4-bit values are arranged on a circle, and adding 5 is shown as moving clockwise by 5 positions. The slide asks $3 + 5 = ?$ and $13 + 5 = ?$.

The circle lists the 16 values clockwise from the top, with 0000 at the top. Binary labels are black and decimal values are red on the slide.

```mermaid
flowchart TD
    n0["0000 (0)"] --> n1["0001 (1)"]
    n1 --> n2["0010 (2)"]
    n2 --> n3["0011 (3)"]
    n3 --> n4["0100 (4)"]
    n4 --> n5["0101 (5)"]
    n5 --> n6["0110 (6)"]
    n6 --> n7["0111 (7)"]
    n7 --> n8["1000 (8)"]
    n8 --> n9["1001 (9)"]
    n9 --> n10["1010 (10)"]
    n10 --> n11["1011 (11)"]
    n11 --> n12["1100 (12)"]
    n12 --> n13["1101 (13)"]
    n13 --> n14["1110 (14)"]
    n14 --> n15["1111 (15)"]
    n15 --> n0
```

Worked examples shown on the slide:

**$3 + 5$**

| | Binary | Decimal |
|---|---|---|
| Operand | 0101 | 5 |
| Operand | 0011 | 3 |
| Sum | 1000 | 8 |

**$13 + 5$**

| | Binary | Decimal |
|---|---|---|
| Operand | 1101 | 13 |
| Operand | 0101 | 5 |
| Sum | 0010 | 2 |

## Slide 13: Hexadecimal digits and their 4-bit binary values <!-- slide 13 -->

A circular diagram places the hexadecimal digits 0 to F clockwise around a circle, each with its 4-bit binary value.

```mermaid
flowchart LR
    N0["0 : 0000"] --> N1["1 : 0001"]
    N1 --> N2["2 : 0010"]
    N2 --> N3["3 : 0011"]
    N3 --> N4["4 : 0100"]
    N4 --> N5["5 : 0101"]
    N5 --> N6["6 : 0110"]
    N6 --> N7["7 : 0111"]
    N7 --> N8["8 : 1000"]
    N8 --> N9["9 : 1001"]
    N9 --> NA["A : 1010"]
    NA --> NB["B : 1011"]
    NB --> NC["C : 1100"]
    NC --> ND["D : 1101"]
    ND --> NE["E : 1110"]
    NE --> NF["F : 1111"]
    NF --> N0
```

## Translation from Binary to Hexadecimal <!-- slide 14 -->

Binary number to convert, split into groups of four bits (colour-coded on the slide):

$$1011\,1100\,0011\,0101_2$$

Each 4-bit group is translated to one hexadecimal digit:

| Binary group | Hex digit |
|---|---|
| 1011 | B |
| 1100 | C |
| 0011 | 3 |
| 0101 | 5 |

The result is written in the following notations:

- $0xBC35$
- $(BC35)_{16}$
- `16'h BC35`

Reference table (hex / binary / dec), as shown on the slide:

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

On the slide, the binary digits of the table rows that are highlighted in yellow are the bits set to 1 for each row.

## Abbreviation with Hexadecimal Numbers <!-- slide 15 -->

The slide shows a clockwise cycle of the 16 hexadecimal digits 0 to F, each paired with its 4-bit binary value. The sequence starts at 0 (0000) at the top and runs through 1 (0001), 2 (0010), 3 (0011) and so on up to F (1111), which is followed by 0 again. A blue hand points from the centre to 3 (0011), with the callout "How do we represent negative numbers?"

```mermaid
flowchart LR
    H0["0 = 0000"] --> H1["1 = 0001"]
    H1 --> H2["2 = 0010"]
    H2 --> H3["3 = 0011"]
    H3 --> H4["4 = 0100"]
    H4 --> H5["5 = 0101"]
    H5 --> H6["6 = 0110"]
    H6 --> H7["7 = 0111"]
    H7 --> H8["8 = 1000"]
    H8 --> H9["9 = 1001"]
    H9 --> HA["A = 1010"]
    HA --> HB["B = 1011"]
    HB --> HC["C = 1100"]
    HC --> HD["D = 1101"]
    HD --> HE["E = 1110"]
    HE --> HF["F = 1111"]
    HF --> H0
    Q["How do we represent negative numbers?"] -.-> H3
```

## Counting the other direction <!-- slide 16 -->

Counting the other direction (from $+0$, the red arrow curves counterclockwise into the negative values) gives the following 4-bit patterns. The slide marks the pattern $1000$ with a blue question mark, so its value is not given.

```mermaid
flowchart LR
    n0["0000 = +0"] --> n1["1111 = -1"]
    n1 --> n2["1110 = -2"]
    n2 --> n3["1101 = -3"]
    n3 --> n4["1100 = -4"]
    n4 --> n5["1011 = -5"]
    n5 --> n6["1010 = -6"]
    n6 --> n7["1001 = -7"]
    n7 --> n8["1000 = ?"]
    n8 --> n9["0111 = +7"]
    n9 --> n10["0110 = +6"]
    n10 --> n11["0101 = +5"]
    n11 --> n12["0100 = +4"]
    n12 --> n13["0011 = +3"]
    n13 --> n14["0010 = +2"]
    n14 --> n15["0001 = +1"]
    n15 --> n0
```

| Binary | Value |
|--------|-------|
| 0000 | +0 |
| 0001 | +1 |
| 0010 | +2 |
| 0011 | +3 |
| 0100 | +4 |
| 0101 | +5 |
| 0110 | +6 |
| 0111 | +7 |
| 1000 | ? |
| 1001 | -7 |
| 1010 | -6 |
| 1011 | -5 |
| 1100 | -4 |
| 1101 | -3 |
| 1110 | -2 |
| 1111 | -1 |

## Two halves: positive and negative <!-- slide 17 -->

The slide arranges the 16 four-bit patterns on a circle, read clockwise from the top (0000 at the top). A dividing line runs from between 1111 and 0000 at the top to between 0111 and 1000 at the bottom, splitting the circle into two halves:

- **Right half, marked "+" in green:** 0000 = +0, 0001 = +1, 0010 = +2, 0011 = +3, 0100 = +4, 0101 = +5, 0110 = +6, 0111 = +7.
- **Left half, marked "−" in red:** 1000 = −8, 1001 = −7, 1010 = −6, 1011 = −5, 1100 = −4, 1101 = −3, 1110 = −2, 1111 = −1.

A single arrow sits on the outer circle between 1110 (−2) and 1111 (−1) and points clockwise toward 0000.

```mermaid
flowchart LR
    n0["0000<br/>+0"]
    n1["0001<br/>+1"]
    n2["0010<br/>+2"]
    n3["0011<br/>+3"]
    n4["0100<br/>+4"]
    n5["0101<br/>+5"]
    n6["0110<br/>+6"]
    n7["0111<br/>+7"]
    n8["1000<br/>-8"]
    n9["1001<br/>-7"]
    n10["1010<br/>-6"]
    n11["1011<br/>-5"]
    n12["1100<br/>-4"]
    n13["1101<br/>-3"]
    n14["1110<br/>-2"]
    n15["1111<br/>-1"]
    n0---n1
    n1---n2
    n2---n3
    n3---n4
    n4---n5
    n5---n6
    n6---n7
    n7---n8
    n8---n9
    n9---n10
    n10---n11
    n11---n12
    n12---n13
    n13---n14
    n14---n15
    n15---n0
    classDef pos fill:#e6f5e6,stroke:#080,color:#080
    classDef neg fill:#fbe6e6,stroke:#c00,color:#c00
    class n0,n1,n2,n3,n4,n5,n6,n7 pos
    class n8,n9,n10,n11,n12,n13,n14,n15 neg
```

## Sign bit as a side effect (4-bit cycle) <!-- slide 18 -->

The most significant bit (MSB) denotes the sign. The 16 four-bit patterns are arranged on a circle. The MSB is the leftmost bit.

- The MSB of $0000$ to $0111$ is $0$. These patterns represent $+0$ to $+7$ and sit on the right half of the circle, marked "+" in green.
- The MSB of $1000$ to $1111$ is $1$. These patterns represent $-8$ to $-1$ and sit on the left half of the circle, marked "−" in red.
- A vertical line divides the circle into the negative half (left) and the positive half (right). It runs from just above $0000$ at the top to just below $1000$ at the bottom.
- An arrow on the circle near $1110$ and $1111$ indicates the direction in which the patterns follow each other: $0000 \to 0001 \to \dots \to 0111 \to 1000 \to \dots \to 1111 \to 0000$.

```mermaid
flowchart TD
    A["0000 (+0)"] --> B["0001 (+1)"]
    B --> C["0010 (+2)"]
    C --> D["0011 (+3)"]
    D --> E["0100 (+4)"]
    E --> F["0101 (+5)"]
    F --> G["0110 (+6)"]
    G --> H["0111 (+7)"]
    H --> I["1000 (-8)"]
    I --> J["1001 (-7)"]
    J --> K["1010 (-6)"]
    K --> L["1011 (-5)"]
    L --> M["1100 (-4)"]
    M --> N["1101 (-3)"]
    N --> O["1110 (-2)"]
    O --> P["1111 (-1)"]
    P --> A
    classDef pos fill:#dff5df,stroke:#2e7d32
    classDef neg fill:#fbe0e0,stroke:#c62828
    class A,B,C,D,E,F,G,H pos
    class I,J,K,L,M,N,O,P neg
```

## Interesting "side effect": the most significant bit denotes the sign <!-- slide 19 -->

Interesting „side effect“: The most significant bit (MSB) denotes the sign.

The slide shows a circle of 4-bit binary codes with their decimal values, split into two halves by a diagonal line:

- **Right half, green "+", labelled "MSB is 0":**
  - 0000 = +0
  - 0001 = +1
  - 0010 = +2
  - 0011 = +3
  - 0100 = +4
  - 0101 = +5
  - 0110 = +6
  - 0111 = +7
- **Left half, red "−", labelled "MSB is 1":**
  - 1000 = −8
  - 1001 = −7
  - 1010 = −6
  - 1011 = −5
  - 1100 = −4
  - 1101 = −3
  - 1110 = −2
  - 1111 = −1

An arrow on the rim points from 1111 (−1) towards 0000 (+0). In each code the MSB is drawn in bold (red for 1, green for 0 in the decimal labels).

## The Most Significant Bit Indicates the Sign <!-- slide 20 -->

The most significant bit (MSB) is the sign bit in this representation, but not "sign followed by magnitude". Instead, the MSB indicates whether the number is positive or negative.

The slide shows a circular ring of 4-bit codes, split by a vertical line from the top (0000, +0) to the bottom:

- **Right half, MSB is 0 (marked "+")**: codes 0000 to 0111 are read clockwise from the top as $+0, +1, +2, +3, +4, +5, +6, +7$. The codes 0000 to 0100 and the value labels are clearly legible, and 0101 is printed next to $+5$/$+6$.
- **Left half, MSB is 1 (marked "−")**: codes 1111, 1110, 1101, 1100 are labelled $-1, -2, -3, -4$ going counter-clockwise from the top. Further down, $-5$, $-6$ and $-7$ appear, with 1011 printed next to them. The bottom of the ring, including the $+7$ label and the remaining codes, is partly covered by a caption box. The code 1000 is printed near the bottom right of that box.
- The ring has a clockwise arrow near the top-left, between 1110 and 1111, pointing towards 0000.

```mermaid
flowchart LR
    P0["0000 (+0)"] --> P1["0001 (+1)"]
    P1 --> P2["0010 (+2)"]
    P2 --> P3["0011 (+3)"]
    P3 --> P4["0100 (+4)"]
    P4 --> P5["+5 (0101 printed nearby)"]
    P5 --> P6["+6"]
    P6 --> P7["+7 (partly hidden)"]
    P7 --> M7["-7"]
    M7 --> M6["-6 (1011 printed nearby)"]
    M6 --> M5["-5"]
    M5 --> M4["1100 (-4)"]
    M4 --> M3["1101 (-3)"]
    M3 --> M2["1110 (-2)"]
    M2 --> M1["1111 (-1)"]
    M1 --> P0
```

The slide also states the following in a caption:

> Important: The most significant bit is not the sign in the traditional sense. Here, we do not have the usual representation as "sign" followed by "magnitude of number". However, the most significant bit "indicates" whether the number is positive or negative.
