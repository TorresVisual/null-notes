# Qwen3-4B-Instruct-2507-Q4_K_M

## con2026_02_Number_Representation.pdf slides 6-34 (8.5s, 981 out tokens)

- **Positional Number System** (6, 8): A number system where the value of a digit depends on its position within the number, using a base b with b different symbols.
- **Decimal Number System** (7, 8): A positional number system with base 10, using digits 0–9, where each position represents a power of 10 (e.g., 10^0, 10^1, 10^2, etc.). _needs: Positional Number System_
- **Binary Number System** (9): A positional number system with base 2, using digits 0 and 1, where each position represents a power of 2 (e.g., 2^0, 2^1, 2^2, etc.). _needs: Positional Number System_
- **Binary to Decimal Conversion** (9): The process of evaluating a binary number by multiplying each bit by its corresponding power of 2 and summing the results. _needs: Binary Number System_
- **Binary Representation of Numbers** (10): A way to represent integers using only the digits 0 and 1, with each bit position corresponding to a power of 2. _needs: Binary Number System_
- **Unsigned Binary Addition** (12): The process of adding two binary numbers without considering sign, using standard binary addition rules. _needs: Binary Representation of Numbers_
- **Hexadecimal Number System** (13, 14): A positional number system with base 16, using digits 0–9 and letters A–F to represent values 10–15. _needs: Positional Number System_
- **Binary to Hexadecimal Conversion** (14): The process of grouping binary digits into sets of four and converting each group to its hexadecimal equivalent. _needs: Hexadecimal Number System_
- **Signed Binary Representation** (17, 19, 21): A method of representing signed integers in binary where the most significant bit (MSB) indicates the sign of the number. _needs: Binary Number System_
- **Two’s Complement Representation** (22, 23, 24): A method of representing negative numbers in binary where the negative of a number is obtained by inverting all bits and adding 1. _needs: Signed Binary Representation_
- **Negation via Two’s Complement** (23, 24): The process of finding the negative of a binary number by inverting all bits and adding 1. _needs: Two’s Complement Representation_
- **Subtraction as Addition of Two’s Complement** (25, 26, 27, 28, 29, 30, 31, 32): Subtracting a number in binary is equivalent to adding its two’s complement representation. _needs: Two’s Complement Representation_
- **Overflow in Binary Arithmetic** (33): A condition that occurs when the result of an addition exceeds the range representable by the available number of bits, leading to incorrect results. _needs: Unsigned Binary Addition_
- **Underflow in Binary Arithmetic** (34): A condition that occurs when the result of a subtraction goes below the representable range, leading to incorrect results. _needs: Subtraction as Addition of Two’s Complement_

## WTH2.pdf slides 1-25 (12.0s, 1395 out tokens)

- **Laplace-Experiment** (3, 4, 5, 6, 7, 8): Ein Experiment, bei dem ein endlicher Wahrscheinlichkeitsraum Ω = {ω₁, ..., ωₙ} mit n < ∞ gegeben ist und jedes Elementarereignis ω die gleiche Wahrscheinlichkeit P(ω) = 1/n besitzt. _needs: diskrete Wahrscheinlichkeitsräume_
- **Wahrscheinlichkeitsmaß in Laplace-Experimenten** (4): Für ein Ereignis A gilt P(A) = |A| / |Φ|, wobei |A| die Anzahl der Elemente in A und |Φ| die Gesamtanzahl der Elementarereignisse ist. _needs: Laplace-Experiment_
- **Urnenmodell: Ziehen ohne Zurücklegen** (9, 10, 11): Ein Modell, bei dem aus einer Urne mit N Kugeln (mit Farben) n Kugeln ohne Zurücklegen gezogen werden, und die Wahrscheinlichkeit für eine bestimmte Verteilung der Farben berechnet wird. _needs: Laplace-Experiment_
- **Hypergeometrische Verteilung** (11): Die Wahrscheinlichkeit, dass bei n Ziehungen ohne Zurücklegen genau k Kugeln einer bestimmten Farbe (z. B. Farbe i) gezogen werden, ist gegeben durch P(|Farbe i| = k) = (N₁ᵏ × N₂ⁿ⁻ᵏ) / (Nⁿ) mit der Konvention aᵇ = 0, wenn b > a. _needs: Urnenmodell: Ziehen ohne Zurücklegen_
- **Urnenmodell: Ziehen mit Zurücklegen** (13, 14, 15): Ein Modell, bei dem aus einer Urne mit N Kugeln n-mal mit Zurücklegen gezogen wird, wobei jedes Mal unabhängig gewählt wird. _needs: Laplace-Experiment_
- **Multinomialverteilung** (16): Die Wahrscheinlichkeit, dass bei n unabhängigen Ziehungen mit Zurücklegen genau kᵢ Kugeln der Farbe i gezogen werden, ist gegeben durch P(|Farbe i| = kᵢ) = n! / (k₁! k₂! ... kₗ!) × p₁ᵏ¹ × p₂ᵏ² × ... × pₗᵏₗ, wobei pᵢ = Nᵢ/N. _needs: Urnenmodell: Ziehen mit Zurücklegen_
- **Binomialverteilung** (17): Ein Spezialfall der Multinomialverteilung mit L = 2 Farben, bei dem die Wahrscheinlichkeit für genau k Erfolge (z. B. 4er beim Würfeln) gegeben ist durch P(|Farbe 1| = k) = C(n,k) × pᵏ × (1−p)ⁿ⁻ᵏ. _needs: Multinomialverteilung_
- **Übergang von hypergeometrischer zu binomialer Verteilung** (19, 21): Wenn die Gesamtanzahl N der Kugeln im Urnenmodell gegen Unendlich geht und das Verhältnis p = N₁/N konstant bleibt, nähern sich die Wahrscheinlichkeiten P(|Farbe 1| = k) der binomialen Verteilung an. _needs: Hypergeometrische Verteilung; Binomialverteilung_
- **Diskreter Wahrscheinlichkeitsraum (endlich)** (22): Ein Wahrscheinlichkeitsraum mit endlichem Stichprobenraum Ω, wobei die Wahrscheinlichkeitsfunktion (PMF) (pᵢ) nicht-negativ ist und ∑ᵢ pᵢ = 1. _needs: Laplace-Experiment_
- **Diskrete Gleichverteilung** (23): Ein Spezialfall des diskreten Wahrscheinlichkeitsraums, bei dem alle Elementarereignisse die gleiche Wahrscheinlichkeit haben, also pᵢ = 1/|Φ| für alle i. _needs: Diskreter Wahrscheinlichkeitsraum (endlich)_
- **Parametrische Familie von PMFs (Binomialverteilung)** (23): Die Wahrscheinlichkeitsfunktion für die Anzahl der Erfolge in n Versuchen mit Erfolgswahrscheinlichkeit p ist gegeben durch pₖ = C(n,k) × pᵏ × (1−p)ⁿ⁻ᵏ für k = 0, ..., n. _needs: Binomialverteilung_
- **Abzählbarer Wahrscheinlichkeitsraum** (25): Ein Wahrscheinlichkeitsraum mit einem abzählbaren Stichprobenraum Ω = {ω₁, ω₂, ...}, bei dem die Wahrscheinlichkeitsfunktion (pₖ) nicht-negativ ist und ∑ₖ pₖ = 1. _needs: diskrete Wahrscheinlichkeitsräume_
