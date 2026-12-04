## Laplace-Experimente <!-- slides 3-8 -->

Dieser Abschnitt behandelt die folgenden Unterkapitel:

- 2.1. Laplace-Experimente
- 2.2. Urnenmodelle: Ziehen ohne Zurücklegen
- 2.3. Urnenmodelle: Ziehen mit Zurücklegen
- 2.4. Von der hypergeometrischen zur Binomialverteilung
- 2.5. Diskrete Wahrscheinlichkeitsräume

### Definition des Laplace-Experiments

Wir betrachten den wichtigen Spezialfall, in dem $\Omega = \{\omega_1, \ldots, \omega_N\}$ mit $1 \le N < \infty$ gilt und jedes Elementarereignis $\omega \in \Omega$ die gleiche Wahrscheinlichkeit besitzt.

Man spricht dann von einem **Laplace-Experiment**.

Es gilt dann wegen (N) und (A):

$$1 \stackrel{(N)}{=} P(\Omega) \stackrel{(A)}{=} \sum_{i=1}^{N} \underbrace{P(\omega_i)}_{\text{alle gleich groß}} = N \times P(\omega).$$

Somit gilt für alle $\omega \in \Omega$:

$$P(\omega) = \frac{1}{N}$$

und daher (warum?) für jedes Ereignis $A$ in $\Omega$:

$$P(A) = \frac{|A|}{|\Omega|} \quad \Longleftarrow \text{das ist ein W-Maß!}$$

### Motivation und Wahl des Wahrscheinlichkeitsraums

Sehr viele nützliche Fragestellungen und bekannte stochastische Modelle lassen sich auf Laplace-Experimente zurückführen oder durch diese motivieren (Symmetrie). Das ist der Inhalt dieses und des nächsten Kapitels.

**Ein wichtiger Punkt ist, dass wir dazu immer den richtigen Wahrscheinlichkeitsraum wählen müssen.**

### Beispiel: Augenzahl beim Würfeln mit zwei Würfeln

Wir interessieren uns für die Augenzahl beim Würfeln mit zwei Würfeln.

- Wie lautet ein geeignetes $\Omega$?
- Beschreibe $A_k = \{\omega : \text{Augenzahl} = k\}$.
- Was ist $P(A_5)$?

### Beispiele: Laplace-Experimente modellieren

Wir versuchen nun ein paar unterschiedliche Fragestellungen als Laplace-Experimente zu modellieren.

- Wir spielen Lotto. Wie hoch ist die Wahrscheinlichkeit, **3 richtige Nummern** zu haben?
- Wir spielen Bridge und bekommen 5 Karten. Wie hoch ist die Wahrscheinlichkeit, **2 Asse**, **2 Könige** und **1 Dame** zu haben?
- Wir fischen in einem Teich mit 100 Forellen und 50 Karpfen. Wir fangen 5 Fische. Wie hoch ist die Wahrscheinlichkeit, **nur Forellen** gefangen zu haben?

### Urnenmodelle

Die Fragen sind an sich recht unterschiedlich. Bevor wir nun jedes Experiment extra modellieren, empfiehlt es sich, die Fragen jeweils in ein einheitliches, abstraktes Modell zu übersetzen. Es hat sich bewährt, auf sogenannte **Urnenmodelle** zurückzugreifen.

> Versuchen Sie diese Experimente mit dem Ziehen von Kugeln aus einer Urne zu vergleichen.

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slides 9-12 -->

## Das Urnenmodell

Viele Beispiele lassen sich auf dieses Urnenmodell zurückführen:

- Eine Urne enthält Kugeln, die mit $L \ge 2$ Farben gefärbt sind.
- Es gibt $N_i$ Kugeln mit Farbe $i$, insgesamt $N = N_1 + \cdots + N_L$ Kugeln.
- Es wird $n$-mal ohne Zurücklegen gezogen, mit $1 \le n \le N$.

Gesucht ist:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = ?$$

## Ansatz als Laplace-Experiment

- Die Kugeln werden nummeriert: $1, \ldots, N$.
- Die Kugeln $1, \ldots, N_1$ haben Farbe 1, die Kugeln $N_1+1, \ldots, N_1+N_2$ haben Farbe 2, usw.
- Jedes Elementarereignis besteht aus einer $n$-Teilmenge von $\{1, \ldots, N\}$.
- Daher liegt ein Laplace-Modell auf diesem Stichprobenraum vor.

## Formale Beschreibung

- Stichprobenraum: $\Omega = \{\{j_1, \ldots, j_n\} \subset \{1, \ldots, N\}\}$
- Anzahl der Elementarereignisse:
$$|\Omega| = \binom{N}{n} = \frac{N!}{n!\,(N-n)!}$$
- Ereignisraum: $\mathcal{A} = \mathcal{P}(\Omega)$
- Jedes Elementarereignis hat die Wahrscheinlichkeit $P(\{j_1, \ldots, j_n\}) = \dfrac{1}{\binom{N}{n}}$.
- Damit gilt für ein Ereignis $A$: $P(A) = \dfrac{|A|}{\binom{N}{n}}$.

## Proposition (Hypergeometrische Verteilung)

Für das obige Urnenmodell gilt:

$$P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = \frac{\binom{N_1}{k_1} \times \cdots \times \binom{N_L}{k_L}}{\binom{N}{n}}$$

Konvention: $\binom{a}{b} = 0$, falls $b > a$.

## Beispiele

**Lotto:** Es werden 6 Zahlen aus $\{1, \ldots, 45\}$ ohne Zurücklegen gewählt.

- Wie groß ist die Wahrscheinlichkeit, dass 4 Zahlen richtig erraten werden?
- Wie groß ist die Wahrscheinlichkeit für einen Lotto-Sechser?

**Fragenkatalog:** Der Professor hat einen Fragenkatalog mit 32 Fragen aufgelegt. Zur Prüfung wählt er jeweils 5 Fragen zufällig aus. Peter hat nur 20 Fragen gelernt.

- Wie groß ist die Wahrscheinlichkeit, dass Peter mindestens 3 Fragen richtig hat?

*Hinweis: Auf den Folien sind die Fragen gestellt; die Lösungen werden dort nicht angegeben.*

Die Bilder auf den Folien sind rein dekorativ (Textfelder bzw. Hervorhebungen).

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slides 13-18 -->

### Motivation: Beispiele

Betrachte die folgenden Beispiele:

- **Würfeln:** Wir würfeln mit 5 Würfeln. Wie groß ist die Wahrscheinlichkeit, genau zwei 4er zu würfeln?
- **Flugbuchung:** Im Mittel stornieren oder verpassen 5 % aller Passagiere ihren Flug. Für einen Flug haben 200 Personen einen Platz gebucht. Wie hoch ist die Wahrscheinlichkeit, dass weniger als 180 den Flug antreten?

Ziel ist es, diese Experimente mit dem Ziehen von Kugeln aus einer Urne zu modellieren.

### Modellannahmen (Ziehen mit Zurücklegen)

Es gelten dieselben Annahmen wie zuvor, die Kugeln werden aber nach dem Ziehen wieder zurückgelegt.

- Eine Urne enthält Kugeln, die mit $L \geq 2$ Farben gefärbt sind.
- Es gibt $N_i$ Kugeln mit Farbe $i$ und insgesamt $N = N_1 + \dots + N_L$ Kugeln.
- Es wird $n$-mal ($n \geq 1$) **mit Zurücklegen** gezogen.

Gesucht ist:

$$P(|\text{Farbe } i| = k_i,\ 1 \leq i \leq L)$$

### Laplace-Ansatz

- Nummeriere die Kugeln $1, \dots, N$.
- Die Kugeln $1, \dots, N_1$ haben Farbe 1, die Kugeln $N_1+1, \dots, N_1+N_2$ haben Farbe 2, usw.
- Ein Elementarereignis ist ein Vektor $(j_1, \dots, j_n) \in \{1, \dots, N\}^n$.
- Damit liegt ein Laplace-Modell auf diesem Stichprobenraum vor.

### Formale Beschreibung

- Ergebnisraum: $\Omega = \{(j_1, \dots, j_n) \in \{1, \dots, N\}^n\}$, also $|\Omega| = N^n$.
- Ereignisraum: $\mathcal{A} = \mathcal{P}(\Omega)$.
- Für jedes Elementarereignis gilt $P(\{(j_1, \dots, j_n)\}) = N^{-n}$, und damit für $A \in \mathcal{A}$: $P(A) = |A| \cdot N^{-n}$.

### Proposition (Multinomialverteilung)

Im obigen Urnenmodell sei $p_i = \frac{N_i}{N}$. Dann gilt:

$$P(|\text{Farbe } i| = k_i,\ 1 \leq i \leq L) = \binom{n}{k_1, k_2, \dots, k_L} \cdot p_1^{k_1} \cdot \dots \cdot p_L^{k_L}$$

mit dem Multinomialkoeffizienten

$$\binom{n}{k_1, \dots, k_L} = \frac{n!}{k_1! \cdot k_2! \cdot \ldots \cdot k_L!}$$

### Korollar (Binomialverteilung)

Ein wichtiger Spezialfall ist die Binomialverteilung, bei der $L = 2$ gilt. Sei

- $p = \frac{N_1}{N}$,
- $q = 1 - p = \frac{N_2}{N}$.

Dann gilt:

$$P(|\text{Farbe } 1| = k) = \binom{n}{k} \cdot p^k \cdot q^{n-k}$$

### Zurück zu den Beispielen

Die Folien formulieren die beiden Beispiele (Würfeln mit genau zwei 4ern; Flugbuchung mit weniger als 180 Erscheinenden) erneut, ohne sie zu lösen. Sie sollen mit dem Urnenmodell mit Zurücklegen modelliert werden.

## Von der hypergeometrischen zur Binomialverteilung <!-- slides 19-20 -->

Im Folgenden untersuchen wir die Zusammenhänge zwischen der hypergeometrischen Verteilung und der Binomialverteilung. Zur Vereinfachung sei $L = 2$.

Angenommen, wir haben $N$ Kugeln in einer Urne. $N_1$ sind schwarz und $N - N_1$ sind weiß. Wir interessieren uns für die Anzahl der schwarzen Kugeln, die wir in $n$ Ziehungen erhalten.

Die binomialen Wahrscheinlichkeiten hängen nur vom Verhältnis $N_1/N$ ab und nicht von den eigentlichen Zahlen $N_1$ und $N$. Dies ist bei der hypergeometrischen Verteilung anders. Falls wir jedoch die Anzahl $N$ der Kugeln in der Urne erhöhen und $p = N_1/N$ und $n$ fixieren, erwarten wir, dass die Wahrscheinlichkeiten $P(|\text{weiß}| = k)$ sich approximativ an die Binomialwahrscheinlichkeiten annähern.

**Formal:**

$$
P(|\text{Farbe 1}| = k) = \frac{\binom{N_1}{k}\cdot\binom{N-N_1}{n-k}}{\binom{N}{n}}
$$

$$
= \frac{\dfrac{N_1!}{k!\,(N_1-k)!}\cdot\dfrac{(N-N_1)!}{(n-k)!\,(N-N_1-n+k)!}}{\dfrac{N!}{n!\,(N-n)!}}
$$

$$
= \binom{n}{k}\,\frac{N_1\cdots(N_1-k+1)\,(N-N_1)\cdots(N-N_1-n+k+1)}{N\cdots(N-k+1)\,(N-k)\cdots(N-n+1)}
$$

Und für jedes fixe $k, \ell$ haben wir

$$
\frac{N_1-\ell}{N-\ell} \to p \qquad\text{und}\qquad \frac{N-N_1-\ell}{N-k-\ell} \to (1-p).
$$
