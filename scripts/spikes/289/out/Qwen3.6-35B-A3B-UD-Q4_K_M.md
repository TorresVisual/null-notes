# Qwen3.6-35B-A3B-UD-Q4_K_M

## con2026_02_Number_Representation.pdf slides 6-34 (41.2s, 1028 out tokens)

- **Positional Number System** (8): A number system where the value of a digit depends on its position, defined by a base b using b different symbols. The value is calculated as the sum of each symbol multiplied by the base raised to the power of its position index.
- **Decimal Number System** (7, 8): The positional number system with base 10, using symbols 0-9. It allows for 10^n possible different values with n positions. _needs: Positional Number System_
- **Binary Number System** (9): The positional number system with base 2, using symbols 0 and 1. It allows for 2^n possible different values with n positions. _needs: Positional Number System_
- **Hexadecimal Abbreviation** (13, 14): A method to abbreviate binary numbers by grouping bits into sets of four and mapping them to hexadecimal symbols (0-9, A-F). _needs: Binary Number System_
- **Unsigned Binary Interpretation** (11): The interpretation of binary numbers where all bits contribute to the magnitude, representing non-negative integers from 0 to 2^n - 1. _needs: Binary Number System_
- **Unsigned Binary Addition** (12): The operation of adding two unsigned binary numbers, which can be visualized as moving clockwise by the value of the added number on a circular number line. _needs: Unsigned Binary Interpretation_
- **Signed Binary Representation (Two's Complement)** (17, 18, 19, 20, 21): A method for representing signed integers where the Most Significant Bit (MSB) indicates the sign (0 for positive, 1 for negative), and the range is split into positive and negative halves. _needs: Binary Number System_
- **Two's Complement Negation** (23): The method to find the negative representation of a number by inverting all bits (one's complement) and adding 1. _needs: Signed Binary Representation (Two's Complement)_
- **Binary Subtraction via Two's Complement** (25, 26, 27, 28, 29, 30, 31, 32): The technique of performing subtraction by adding the two's complement of the subtrahend to the minuend, effectively moving counterclockwise on the number line. _needs: Two's Complement Negation; Unsigned Binary Addition_
- **Overflow** (33): An error condition in signed arithmetic where the result of an addition exceeds the maximum positive value representable in the given bit width. _needs: Signed Binary Representation (Two's Complement)_
- **Underflow** (34): An error condition in signed arithmetic where the result of an addition exceeds the minimum negative value representable in the given bit width. _needs: Signed Binary Representation (Two's Complement)_

## WTH2.pdf slides 1-25 (38.1s, 893 out tokens)

- **Laplace-Experiment** (4): Ein Wahlexperiment mit endlichem Ergebnisraum ℱ = {ω₁, ..., ωₙ}, bei dem jedes Elementarereignis die gleiche Wahrscheinlichkeit P(ω) = 1/N besitzt. Für ein Ereignis A gilt P(A) = |A|/|ℱ|.
- **Hypergeometrische Verteilung** (11): Beschreibt die Wahrscheinlichkeit, bei n Ziehungen ohne Zurücklegen aus einer Urne mit N Kugeln (Nᵢ Kugeln der Farbe i) genau kᵢ Kugeln der Farbe i zu ziehen. Formel: P(|Farbe i| = kᵢ) = (∏ Nᵢ choose kᵢ) / (N choose n). _needs: Laplace-Experiment_
- **Multinomialverteilung** (16): Beschreibt die Wahrscheinlichkeit, bei n Ziehungen mit Zurücklegen aus einer Urne mit N Kugeln (Nᵢ Kugeln der Farbe i, pᵢ = Nᵢ/N) genau kᵢ Kugeln der Farbe i zu ziehen. Formel: P(|Farbe i| = kᵢ) = (n! / ∏ kᵢ!) × ∏ pᵢ^kᵢ. _needs: Laplace-Experiment_
- **Binomialverteilung** (17): Spezialfall der Multinomialverteilung mit L=2 Farben. Bei n unabhängigen Versuchen mit Erfolgswahrscheinlichkeit p ist die Wahrscheinlichkeit für genau k Erfolge: P(|Farbe 1| = k) = (n choose k) × pᵏ × (1-p)ⁿ⁻ᵏ. _needs: Multinomialverteilung_
- **Konvergenz Hypergeometrisch zu Binomial** (21): Wenn die Anzahl der Kugeln N gegen unendlich geht (N → ∞) bei festem n und festem Verhältnis p = N₁/N, konvergieren die Wahrscheinlichkeiten der hypergeometrischen Verteilung gegen die der Binomialverteilung. _needs: Hypergeometrische Verteilung; Binomialverteilung_
- **Diskreter Wahrscheinlichkeitsraum (Endlich)** (22): Ein Wahrscheinlichkeitsraum mit endlichem Ergebnisraum ℱ. Die Wahrscheinlichkeit eines Ereignisses A ist definiert als Summe der Wahrscheinlichkeiten pₖ der enthaltenen Elementarereignisse ωₖ. Die Folge (pₖ) heißt Wahrscheinlichkeitsfunktion (PMF).
- **Diskreter Wahrscheinlichkeitsraum (Abzählbar)** (25): Ein Wahrscheinlichkeitsraum mit abzählbar unendlichem Ergebnisraum ℱ = {ω₁, ω₂, ...}. Die Wahrscheinlichkeit eines Ereignisses A ist definiert als Summe der Wahrscheinlichkeiten pₖ der enthaltenen Elementarereignisse ωₖ, wobei Σ pₖ = 1.
