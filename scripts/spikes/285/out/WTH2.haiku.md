## Kursaufbau <!-- slide 2 -->

Der Kurs gliedert sich in folgende Themen:

1. Wahrscheinlichkeitsräume.
2. **Laplace-Experimente.** (im Slide blau hervorgehoben)
3. Wichtige diskrete Verteilungen.
4. Zufallsvariablen.
5. Zufallsvektoren.
6. Momente.
7. Bedingte Wahrscheinlichkeiten.
8. Unabhängigkeit.
9. Konvergenz von Zufallsvariablen.
10. Der zentrale Grenzwertsatz.

## Laplace-Experimente <!-- slides 3-8 -->

### Laplace-Experimente als Spezialfall

Wir betrachten den Spezialfall, in dem $\Omega = \{\omega_1, \ldots, \omega_N\}$ mit $1 \le N < \infty$ gilt und jedes Elementarereignis $\omega \in \Omega$ die gleiche Wahrscheinlichkeit besitzt. Man spricht dann von einem **Laplace-Experiment**.

Aus (N) und (A) folgt:

$$1 \stackrel{(N)}{=} P(\Omega) \stackrel{(A)}{=} \sum_{i=1}^{N} \underbrace{P(\omega_i)}_{\text{alle gleich groß}} = N \times P(\omega)$$

Damit gilt für alle $\omega \in \Omega$:

$$P(\omega) = \frac{1}{N}$$

Warum das so ist, ist als Frage im Skript offen gelassen (warum?).

Daraus folgt für jedes Ereignis $A \subseteq \Omega$:

$$P(A) = \frac{|A|}{|\Omega|}$$

Dies ist ein W-Maß.

### Motivation und Wahl des Wahrscheinlichkeitsraums

Sehr viele nützliche Fragestellungen und bekannte stochastische Modelle lassen sich auf Laplace-Experimente zurückführen oder durch diese motivieren (Symmetrie). Das ist der Inhalt dieses und des nächsten Kapitels.

Ein wichtiger Punkt dabei ist, dass immer der richtige Wahrscheinlichkeitsraum gewählt werden muss.

### Beispiel: Augensumme beim Würfeln mit zwei Würfeln

Wir interessieren uns für die Augenzahl beim Würfeln mit zwei Würfeln.

- Wie lautet ein geeignetes $\Omega$?
- Beschreibe $A_k = \{\omega : \text{Augenzahl} = k\}$.
- Was ist $P(A_5)$?

### Beispiele, die als Laplace-Experimente modelliert werden sollen

- Lotto: Wie hoch ist die Wahrscheinlichkeit, 3 richtige Nummern zu haben?
- Bridge: Wir bekommen 5 Karten. Wie hoch ist die Wahrscheinlichkeit, 2 Asse, 2 Könige und 1 Dame zu haben?
- Teich: Es gibt 100 Forellen und 50 Karpfen. Wir fangen 5 Fische. Wie hoch ist die Wahrscheinlichkeit, nur Forellen gefangen zu haben?

Die Fragen sind recht unterschiedlich. Bevor jedes Experiment einzeln modelliert wird, empfiehlt es sich, die Fragen in ein einheitliches, abstraktes Modell zu übersetzen. Dafür hat sich der Rückgriff auf sogenannte **Urnenmodelle** bewährt. Diese Experimente sollen mit dem Ziehen von Kugeln aus einer Urne verglichen werden.

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slides 9-12 -->

Alle folgenden Beispiele lassen sich auf das folgende Urnenmodell zurückführen.

### Modell

Eine Urne enthält Kugeln, die mit $L \ge 2$ Farben gefärbt sind. Es gibt $N_i$ Kugeln mit Farbe $i$ und insgesamt $N = N_1 + \dots + N_L$ Kugeln. Man zieht $n$ mal ($1 \le n \le N$) ohne Zurücklegen. Gesucht ist

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L)$$

### Ansatz als Laplace-Experiment

- Die Kugeln werden nummeriert $1, \dots, N$. Kugeln $1, \dots, N_1$ haben Farbe 1, Kugeln $N_1+1, \dots, N_1+N_2$ haben Farbe 2, usw.
- Jedes Elementarereignis besteht aus einer $n$-Teilmenge von $\{1, \dots, N\}$.
- Daher liegt ein Laplace-Modell auf diesem Stichprobenraum vor.

### Formal

- $\Omega = \{\{j_1, \dots, j_n\} \subset \{1, \dots, N\}\}$, mit $|\Omega| = \binom{N}{n} = \dfrac{N!}{n!\,(N-n)!}$
- $\mathcal{A} = \mathcal{P}(\Omega)$
- $P(\{j_1, \dots, j_n\}) = \dfrac{1}{\binom{N}{n}}$, also $P(A) = \dfrac{|A|}{\binom{N}{n}}$

### Proposition (Hypergeometrische Verteilung)

Für das obige Urnenmodell gilt

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = \frac{\binom{N_1}{k_1} \cdot \dots \cdot \binom{N_L}{k_L}}{\binom{N}{n}}$$

mit der Konvention $\binom{a}{b} = 0$, falls $b > a$.

### Beispiele

**Lotto:** Wir wählen 6 Zahlen aus $\{1, \dots, 45\}$ ohne Zurücklegen. Wie groß ist die Wahrscheinlichkeit, dass wir 4 richtig erraten? Wie groß ist die Wahrscheinlichkeit für einen Lotto-Sechser?

**Fragenkatalog:** Für eine Prüfung hat der Professor einen Fragenkatalog mit 32 Fragen aufgelegt. Zur Prüfung wählt er jeweils 5 Fragen zufällig aus. Peter hat nur 20 Fragen gelernt. Wie groß ist die Wahrscheinlichkeit, dass er mindestens 3 richtig hat?

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slides 13-18 -->

### Beispiele

- **Würfeln:** Wir würfeln mit 5 Würfeln. Wie groß ist die Wahrscheinlichkeit, genau zwei 4er zu würfeln?
- **Flugbuchung:** Im Mittel stornieren oder verpassen 5 % aller Passagiere ihren Flug. Für einen Flug haben 200 Personen einen Platz gebucht. Wie hoch ist die Wahrscheinlichkeit, dass weniger als 180 den Flug antreten? (Auf Folie 18 heißt es dafür: „…dass weniger als 180 auftauchen“.)

Diese Experimente lassen sich mit dem Ziehen von Kugeln aus einer Urne modellieren.

### Modellannahmen (Ziehen mit Zurücklegen)

Wir treffen dieselben Annahmen wie zuvor, die Kugeln werden aber jeweils wieder zurückgelegt.

- Eine Urne enthält Kugeln, die mit $L \ge 2$ Farben gefärbt sind.
- Es gibt $N_i$ Kugeln mit Farbe $i$ und insgesamt $N = N_1 + \dots + N_L$ Kugeln.
- Es wird $n$-mal (mit $n \ge 1$) mit Zurücklegen gezogen.

Gesucht ist:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L)$$

### Laplace-Ansatz

- Die Kugeln werden nummeriert $1, \dots, N$.
- Die Kugeln $1, \dots, N_1$ haben Farbe 1, die Kugeln $N_1 + 1, \dots, N_1 + N_2$ haben Farbe 2 usw.
- Ein Elementarereignis ist ein Vektor $(j_1, \dots, j_n) \in \{1, \dots, N\}^n$.
- Damit liegt ein Laplace-Modell auf diesem Stichprobenraum vor.

### Formal

- $\Omega = \{(j_1, \dots, j_n) \in \{1, \dots, N\}^n\}$, also $|\Omega| = N^n$
- $\mathcal{A} = \mathcal{P}(\Omega)$
- $P(\{(j_1, \dots, j_n)\}) = N^{-n}$, also $P(A) = |A| \cdot N^{-n}$

### Proposition (Multinomialverteilung)

Im obigen Urnenmodell sei $p_i = \dfrac{N_i}{N}$. Dann gilt:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = \binom{n}{k_1, k_2, \dots, k_L} \, p_1^{k_1} \times \dots \times p_L^{k_L}$$

mit dem Multinomialkoeffizienten

$$\binom{n}{k_1, \dots, k_L} = \frac{n!}{k_1! \, k_2! \cdots k_L!}$$

### Korollar (Binomialverteilung)

Ein wichtiger Spezialfall ist die Binomialverteilung; hierbei ist $L = 2$.

Im Modell mit $L = 2$ sei

$$p = \frac{N_1}{N}, \qquad q = 1 - p = \frac{N_2}{N}.$$

Dann gilt:

$$P(|\text{Farbe } 1| = k) = \binom{n}{k} \times p^k \times q^{n-k}$$

## Von der hypergeometrischen zur Binomialverteilung <!-- slides 19-20 -->

Im Folgenden untersuchen wir die Zusammenhänge zwischen der hypergeometrischen Verteilung und der Binomialverteilung. Zur Vereinfachung sei $L = 2$.

Angenommen, wir haben $N$ Kugeln in einer Urne. $N_1$ sind schwarz und $N - N_1$ sind weiß. Wir interessieren uns für die Anzahl der schwarzen Kugeln, die wir in $n$ Ziehungen erhalten. Die binomialen Wahrscheinlichkeiten hängen nur vom Verhältnis $N_1/N$ ab und nicht von den eigentlichen Zahlen $N_1$ und $N$.

Dies ist bei der hypergeometrischen Verteilung anders. Falls wir jedoch die Anzahl $N$ der Kugeln in der Urne erhöhen und $p = N_1/N$ und $n$ fixieren, erwarten wir, dass die Wahrscheinlichkeiten $P(|\text{weiß}| = k)$ sich approximativ an die Binomialwahrscheinlichkeiten annähern.

**Formal:**

$$
P(|\text{Farbe 1}| = k) = \frac{\binom{N_1}{k}\binom{N-N_1}{n-k}}{\binom{N}{n}} = \frac{N_1!}{k!(N_1-k)!}\cdot\frac{(N-N_1)!}{(n-k)!(N-N_1-n+k)!}\cdot\frac{n!(N-n)!}{N!}
$$

$$
= \binom{n}{k} \frac{N_1 \cdots (N_1-k+1)\,(N-N_1)\cdots(N-N_1-n+k+1)}{N \cdots (N-k+1)\,(N-k)\cdots(N-n+1)}
$$

Und für jedes fixe $k, \ell$ haben wir

$$
\frac{N_1-\ell}{N-\ell} \to p \qquad \text{und} \qquad \frac{N-N_1-\ell}{N-k-\ell} \to (1-p).
$$
