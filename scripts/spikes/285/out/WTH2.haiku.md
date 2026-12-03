## Laplace-Experimente und Urnenmodelle <!-- slides 3-8 -->

### Gliederung

1. Laplace-Experimente.
2. Urnenmodelle: Ziehen ohne Zurücklegen.
3. Urnenmodelle: Ziehen mit Zurücklegen.
4. Von der hypergeometrischen zur Binomialverteilung.
5. Diskrete Wahrscheinlichkeitsräume.

### Laplace-Experiment

Wir betrachten den wichtigen Spezialfall, dass $\Omega = \{\omega_1, \ldots, \omega_N\}$ mit $1 \leq N < \infty$ ist und jedes Elementarereignis $\omega \in \Omega$ die gleiche Wahrscheinlichkeit besitzt.

> Man spricht dann von einem **Laplace-Experiment**.

Es gilt dann wegen (N) und (A):

$$1 \stackrel{(N)}{=} P(\Omega) \stackrel{(A)}{=} \sum_{i=1}^{N} P(\omega_i) = N \times P(\omega)$$

(Der Summand $P(\omega_i)$ ist für alle $i$ gleich groß.)

Somit gilt für alle $\omega \in \Omega$, dass $P(\omega) = \frac{1}{N}$ und daher (warum?) für jedes Ereignis $A$ in $\Omega$, dass

$$P(A) = \frac{|A|}{|\Omega|} \quad \Leftarrow \text{das ist ein W-Maß!}$$

### Motivation und Wahl des Wahrscheinlichkeitsraums

Sehr viele nützliche Fragestellungen und bekannte stochastische Modelle lassen sich auf Laplace-Experimente zurückführen oder durch diese motivieren (Symmetrie).

$\Rightarrow$ Das ist der Inhalt dieses und des nächsten Kapitels.

**Ein wichtiger Punkt ist, dass wir dazu immer den richtigen Wahrscheinlichkeitsraum wählen müssen.**

### Beispiel: Augenzahl beim Würfeln mit zwei Würfeln

Wir interessieren uns für die Augenzahl beim Würfeln mit zwei Würfeln.

- Wie lautet ein geeignetes $\Omega$?
- Beschreibe $A_k = \{\omega : \text{Augenzahl} = k\}$.
- Was ist $P(A_5)$?

### Beispiele zur Modellierung als Laplace-Experiment

Wir versuchen nun ein paar unterschiedliche Fragestellungen als Laplace-Experimente zu modellieren.

- **Lotto:** Wie hoch ist die Wahrscheinlichkeit, 3 richtige Nummern zu haben?
- **Bridge:** Wir bekommen 5 Karten. Wie hoch ist die Wahrscheinlichkeit, 2 Asse, 2 Könige und 1 Dame zu haben?
- **Teich:** Wir fischen in einem Teich mit 100 Forellen und 50 Karpfen. Wir fangen 5 Fische. Wie hoch ist die Wahrscheinlichkeit, nur Forellen gefangen zu haben?

### Urnenmodelle

Die Fragen sind an sich recht unterschiedlich. Bevor wir nun jedes Experiment extra modellieren, empfiehlt es sich, die Fragen jeweils in ein einheitliches, abstraktes Modell zu übersetzen. Es hat sich bewährt, auf sogenannte **Urnenmodelle** zurückzugreifen.

> Versuchen Sie diese Experimente mit dem Ziehen von Kugeln aus einer Urne zu vergleichen.

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slides 9-12 -->

### Das Urnenmodell

Alle folgenden Beispiele lassen sich auf das folgende Urnenmodell zurückführen:

Eine Urne enthält Kugeln, die mit $L \ge 2$ Farben gefärbt sind. Es gibt $N_i$ Kugeln mit Farbe $i$ und insgesamt $N = N_1 + \cdots + N_L$ Kugeln. Wir ziehen $n$ mal ($1 \le n \le N$) ohne Zurücklegen. Gesucht ist

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = ?$$

### Ansatz als Laplace-Experiment

- Die Kugeln werden nummeriert: $1, \ldots, N$.
- Die Kugeln $1, \ldots, N_1$ haben Farbe 1, die Kugeln $N_1+1, \ldots, N_1+N_2$ haben Farbe 2, usw.
- Jedes Elementarereignis besteht aus einer $n$-Teilmenge von $\{1, \ldots, N\}$.
- Daher liegt ein Laplacemodell auf diesem Stichprobenraum vor.

### Formal

- Stichprobenraum: $\Omega = \{\{j_1, \ldots, j_n\} \subset \{1, \ldots, N\}\}$, mit
$$|\Omega| = \binom{N}{n} = \frac{N!}{n!\,(N-n)!}.$$
- Ereignisalgebra: $\mathcal{A} = \mathcal{P}(\Omega)$.
- Für jedes Elementarereignis gilt $P(\{j_1, \ldots, j_n\}) = \dfrac{1}{\binom{N}{n}}$, also für $A \in \mathcal{A}$:
$$P(A) = \frac{|A|}{\binom{N}{n}}.$$

### Proposition (Hypergeometrische Verteilung)

Für das obige Urnenmodell gilt:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = \frac{\binom{N_1}{k_1} \cdot \ldots \cdot \binom{N_L}{k_L}}{\binom{N}{n}}$$

Konvention: $\binom{a}{b} = 0$, falls $b > a$.

### Beispiele

**Lotto:** Wir wählen 6 Zahlen aus $\{1, \ldots, 45\}$ ohne Zurücklegen.
- Wie groß ist die Wahrscheinlichkeit, dass wir 4 richtig erraten?
- Wie groß ist die Wahrscheinlichkeit für einen Lotto-Sechser?

**Fragenkatalog:** Für eine Prüfung hat der Professor einen Fragenkatalog mit 32 Fragen aufgelegt. Zur Prüfung wählt er jeweils 5 Fragen zufällig aus. Peter hat nur 20 Fragen gelernt.
- Wie groß ist die Wahrscheinlichkeit, dass er mindestens 3 richtig hat?

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slides 13-18 -->

### Beispiele zur Modellierung

Zwei Beispiele dienen als Ausgangspunkt:

- **Würfeln:** Es wird mit 5 Würfeln gewürfelt. Gesucht ist die Wahrscheinlichkeit, genau zwei 4er zu würfeln.
- **Flugbuchung:** Im Mittel stornieren oder verpassen 5 % aller Passagiere ihren Flug. Für einen Flug haben 200 Personen einen Platz gebucht. Gesucht ist die Wahrscheinlichkeit, dass weniger als 180 Personen den Flug antreten (bzw. auftauchen).

Ziel ist es, diese Experimente mit dem Ziehen von Kugeln aus einer Urne zu modellieren.

### Das Urnenmodell mit Zurücklegen

Es gelten dieselben Annahmen wie zuvor, die Kugeln werden jedoch nach dem Ziehen wieder zurückgelegt.

- Eine Urne enthält Kugeln, die mit $L \ge 2$ Farben gefärbt sind.
- Es gibt $N_i$ Kugeln mit Farbe $i$ und insgesamt $N = N_1 + \cdots + N_L$ Kugeln.
- Es wird $n$-mal ($n \ge 1$) **mit Zurücklegen** gezogen.

Gesucht ist:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L)$$

### Laplace-Ansatz

- Die Kugeln werden nummeriert: $1, \ldots, N$.
- Die Kugeln $1, \ldots, N_1$ haben Farbe 1, die Kugeln $N_1 + 1, \ldots, N_1 + N_2$ haben Farbe 2 usw.
- Jedes Elementarereignis besteht aus einem Vektor $(j_1, \ldots, j_n) \in \{1, \ldots, N\}^n$.
- Damit liegt ein Laplace-Modell auf diesem Stichprobenraum vor.

### Formale Beschreibung

- $\Omega = \{(j_1, \ldots, j_n) \in \{1, \ldots, N\}^n\}$, also $|\Omega| = N^n$.
- $\mathcal{A} = \mathcal{P}(\Omega)$.
- $P(\{(j_1, \ldots, j_n)\}) = N^{-n}$, also $P(A) = |A| \cdot N^{-n}$ für $A \in \mathcal{A}$.

### Proposition (Multinomialverteilung)

Im obigen Urnenmodell sei $p_i = \dfrac{N_i}{N}$. Dann gilt:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = \binom{n}{k_1, k_2, \ldots, k_L} \cdot p_1^{k_1} \cdot \ldots \cdot p_L^{k_L}$$

mit dem Multinomialkoeffizienten

$$\binom{n}{k_1, k_2, \ldots, k_L} = \frac{n!}{k_1! \cdot k_2! \cdot \ldots \cdot k_L!}$$

### Korollar (Binomialverteilung)

Ein wichtiger Spezialfall ist die Binomialverteilung; hierbei ist $L = 2$.

Im Modell mit $L = 2$ sei

$$p = \frac{N_1}{N}, \qquad q = 1 - p = \frac{N_2}{N}.$$

Dann gilt:

$$P(|\text{Farbe } 1| = k) = \binom{n}{k} \cdot p^k \cdot q^{n-k}$$


## Von der hypergeometrischen zur Binomialverteilung <!-- slides 19-20 -->

Im Folgenden untersuchen wir die Zusammenhänge zwischen der hypergeometrischen Verteilung und der Binomialverteilung. Zur Vereinfachung sei $L = 2$.

Angenommen, wir haben $N$ Kugeln in einer Urne. $N_1$ sind schwarz und $N - N_1$ sind weiß. Wir interessieren uns für die Anzahl der schwarzen Kugeln, die wir in $n$ Ziehungen erhalten.

Die binomialen Wahrscheinlichkeiten hängen nur vom Verhältnis $N_1/N$ ab und nicht von den eigentlichen Zahlen $N_1$ und $N$.

Dies ist bei der hypergeometrischen Verteilung anders. Falls wir jedoch die Anzahl $N$ der Kugeln in der Urne erhöhen und $p = N_1/N$ und $n$ fixieren, erwarten wir, dass die Wahrscheinlichkeiten $P(|\text{weiß}| = k)$ sich approximativ an die Binomialwahrscheinlichkeiten annähern.

**Formal:**

$$
P(|\text{Farbe 1}| = k) = \frac{\binom{N_1}{k}\binom{N-N_1}{n-k}}{\binom{N}{n}} = \frac{\dfrac{N_1!}{k!\,(N_1-k)!}\cdot\dfrac{(N-N_1)!}{(n-k)!\,(N-N_1-n+k)!}}{\dfrac{N!}{n!\,(N-n)!}}
$$

$$
= \binom{n}{k}\,\frac{N_1\cdots(N_1-k+1)\,(N-N_1)\cdots(N-N_1-n+k+1)}{N\cdots(N-k+1)\,(N-k)\cdots(N-n+1)}
$$

Und für jedes fixe $k, \ell$ haben wir

$$
\frac{N_1-\ell}{N-\ell}\to p \qquad\text{und}\qquad \frac{N-N_1-\ell}{N-k-\ell}\to(1-p).
$$
