## Laplace-Experimente <!-- slide 4 -->

# Laplace-Experimente

## Definition
- Betrachtet wird der Spezialfall $\Omega = \{\omega_1, \ldots, \omega_N\}$ mit $1 \leq N < \infty$.
- Jedes Elementarereignis $\omega \in \Omega$ besitzt **die gleiche Wahrscheinlichkeit**.
- Man spricht dann von einem **Laplace-Experiment**.

## Herleitung
Aus (N) und (A) folgt:

$$1 = P(\Omega) \overset{(N),(A)}{=} \sum_{i=1}^{N} P(\omega_i) = N \times P(\omega)$$

Dabei sind alle $P(\omega_i)$ gleich groß und jeweils gleich $P(\omega)$.

## Folgerungen
- Für alle $\omega \in \Omega$ gilt: $P(\omega) = \frac{1}{N}$
- Für jedes Ereignis $A \subseteq \Omega$ gilt: $P(A) = \frac{|A|}{|\Omega|}$
  - Dies ist ein W-Maß (Wahrscheinlichkeitsmaß).

## Offene Frage (zum Nachdenken)
- **Warum** gilt $P(\omega) = \frac{1}{N}$ für alle $\omega \in \Omega$? Die Folie stellt diese Frage ohne Antwort.

## Laplace-Experimente <!-- slide 5 -->

# Laplace-Experimente

- Sehr viele nützliche Fragestellungen und bekannte stochastische Modelle lassen sich auf Laplace-Experimente zurückführen oder durch diese motivieren (Symmetrie).
- Das ist der Inhalt dieses und des nächsten Kapitels.
- **Wichtiger Punkt:** Wir müssen dazu immer den richtigen Wahrscheinlichkeitsraum wählen.

## Kernaussagen

- **Anwendung:** Viele Fragestellungen und bekannte Modelle basieren auf Laplace-Experimenten oder werden durch sie motiviert.
- **Begründung:** Die Motivation erfolgt über Symmetrie.
- **Vorgehen:** Der passende Wahrscheinlichkeitsraum muss immer gewählt werden.


## Laplace-Experimente <!-- slide 6 -->

# Laplace-Experimente

## Beispiel: Augenzahl beim Würfeln mit zwei Würfeln

Interessierend ist die **Augenzahl** beim Würfeln mit zwei Würfeln.

### Fragen

1. **Geeignetes Ergebnisraum:** Wie lautet ein geeignetes $\Omega$?
2. **Ereignisse:** Beschreibe
   $$A_k = \{\omega : \text{Augenzahl} = k\}$$
3. **Wahrscheinlichkeit:** Was ist $P(A_5)$?

### Kernpunkte
- Gegenstand: Augenzahl beim Würfeln mit zwei Würfeln
- Zu bestimmen: ein geeignetes $\Omega$, die Beschreibung von $A_k$ und $P(A_5)$


## Laplace-Experimente <!-- slide 7 -->

# Laplace-Experimente

Ziel: Verschiedene Fragestellungen als Laplace-Experimente modellieren.

## Beispiele

**1. Lotto**
- Gesucht: Wahrscheinlichkeit, $3$ richtige Nummern zu haben.

**2. Bridge**
- Situation: Man bekommt $5$ Karten.
- Gesucht: Wahrscheinlichkeit, $2$ Asse, $2$ Könige und $1$ Dame zu haben.

**3. Teich mit Fischen**
- Situation: Ein Teich mit $100$ Forellen und $50$ Karpfen. Es werden $5$ Fische gefangen.
- Gesucht: Wahrscheinlichkeit, nur Forellen gefangen zu haben.

## Laplace-Experimente <!-- slide 8 -->

## Laplace-Experimente

- Die Fragen der Laplace-Experimente sind an sich recht unterschiedlich.
- Statt jedes Experiment einzeln zu modellieren, empfiehlt es sich, die Fragen jeweils in ein **einheitliches abstraktes Modell** zu übersetzen.
- Dafür hat sich der Rückgriff auf sogenannte **Urnenmodelle** bewährt.
- Merksatz: Die Experimente sollen mit dem **Ziehen von Kugeln aus einer Urne** verglichen werden.

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slide 9 -->

## Urnenmodelle: Ziehen ohne Zurücklegen

**Kernaussage:** Alle diesen Beispiele lassen sich auf dasselbe Urnenmodell zurückführen.

### Modell

- Eine Urne enthält Kugeln, die mit $L \ge 2$ Farben gefärbt sind.
- Es gibt $N_i$ Kugeln mit Farbe $i$.
- Gesamtzahl der Kugeln: $N = N_1 + \dots + N_L$.
- Es wird $n$-mal gezogen mit $1 \le n \le N$, **ohne Zurücklegen**.

### Gesuchte Größe

$$P\big(|\text{Farbe } i| = k_i,\ 1 \le i \le L\big) = ?$$

Also die Wahrscheinlichkeit, dass unter den $n$ gezogenen Kugeln genau $k_i$ Kugeln der Farbe $i$ sind, für alle $i = 1, \dots, L$.

### Merksätze

- Ziehen **ohne Zurücklegen**: Die Zusammensetzung der Urne ändert sich nach jedem Zug.
- Parameter: $L$ (Anzahl Farben), $N_i$ (Anzahl Kugeln pro Farbe), $N$ (Gesamtzahl), $n$ (Anzahl Züge), $k_i$ (gewünschte Anzahl Kugeln pro Farbe).

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slide 10 -->

## Urnenmodelle: Ziehen ohne Zurücklegen

**Ansatz für ein Laplace-Experiment:**

1. Nummeriere die Kugeln $1, \dots, N$.
2. Kugeln $1, \dots, N_1$ haben Farbe 1, Kugeln $N_1+1, \dots, N_1+N_2$ haben Farbe 2, usw.
3. Jedes Elementarereignis besteht aus einer $n$-Teilmenge von $\{1, \dots, N\}$.
4. $\Rightarrow$ Laplacemodell auf diesem Stichprobenraum.

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slide 11 -->

## Urnenmodelle: Ziehen ohne Zurücklegen

### Formales

- Ergebnisraum: $\Omega = \{\{j_1, \dots, j_n\} \subset \{1, \dots, N\}\}$
  - Anzahl: $|\Omega| = \binom{N}{n} = \dfrac{N!}{n!\,(N-n)!}$
- Ereignisraum: $\mathcal{A} = \mathcal{P}(\Omega)$
- Wahrscheinlichkeit eines Elementarereignisses: $P(\{j_1, \dots, j_n\}) = \dfrac{1}{\binom{N}{n}}$
- Für ein Ereignis $A$ gilt: $P(A) = \dfrac{|A|}{\binom{N}{n}}$

### Proposition (Hypergeometrische Verteilung)

Im obigen Urnenmodell gilt:

$$
P\big(|\text{Farbe } i| = k_i,\ 1 \le i \le L\big) = \frac{\binom{N_1}{k_1} \times \cdots \times \binom{N_L}{k_L}}{\binom{N}{n}}
$$

**Konvention:** $\binom{a}{b} = 0$, falls $b > a$.

## Urnenmodelle: Ziehen ohne Zurücklegen <!-- slide 12 -->

# Urnenmodelle: Ziehen ohne Zurücklegen

## Beispiel (Lotto)

**Gegeben:**
- Wir wählen 6 Zahlen aus $\{1, \ldots, 45\}$ ohne Zurücklegen.

**Fragen:**
- Wie groß ist die Wahrscheinlichkeit, dass wir 4 richtig erraten?
- Wie groß ist die Wahrscheinlichkeit für einen Lotto-Sechser?

## Beispiel (Fragenkatalog)

**Gegeben:**
- Fragenkatalog mit 32 Fragen.
- Zur Prüfung wählt der Professor jeweils 5 Fragen zufällig aus.
- Peter hat nur 20 Fragen gelernt.

**Frage:**
- Wie groß ist die Wahrscheinlichkeit, dass Peter mindestens 3 richtig hat?


## Urnenmodelle: Ziehen mit Zurücklegen <!-- slide 13 -->

# Urnenmodelle: Ziehen mit Zurücklegen

## Thema
- Modellierung von Zufallsexperimenten durch das **Ziehen von Kugeln aus einer Urne** (Ziehen mit Zurücklegen).

## Beispiele

### Beispiel 1: Würfeln
- Es wird mit 5 Würfeln gewürfelt.
- Gefragt: Wie groß ist die Wahrscheinlichkeit, genau zwei 4er zu würfeln?

### Beispiel 2: Flugpassagiere
- Bekannt: Im Mittel stornieren oder verpassen 5 % aller Passagiere ihren Flug.
- Für einen Flug haben 200 Personen einen Platz gebucht.
- Gefragt: Wie hoch ist die Wahrscheinlichkeit, dass weniger als 180 den Flug antreten?

## Aufgabe
- Versuchen Sie, diese Experimente mit dem Ziehen von Kugeln aus einer Urne zu modellieren.


## Urnenmodelle: Ziehen mit Zurücklegen <!-- slide 14 -->

## Urnenmodelle: Ziehen mit Zurücklegen

**Kernidee:** Es gelten dieselben Annahmen wie zuvor, die Kugeln werden jedoch nach jedem Zug wieder zurückgelegt.

### Gegeben
- Eine Urne enthält Kugeln, die mit $L \geq 2$ Farben gefärbt sind.
- $N_i$ Kugeln haben Farbe $i$.
- Insgesamt gibt es $N = N_1 + \dots + N_L$ Kugeln.
- Es wird $n$-mal gezogen, mit $n \geq 1$, und zwar **mit Zurücklegen**.

### Gesucht
$$P\big(|\text{Farbe } i| = k_i,\ 1 \leq i \leq L\big) = ?$$

- Gemeint ist die Wahrscheinlichkeit, dass die Anzahl der gezogenen Kugeln mit Farbe $i$ jeweils gleich $k_i$ ist, für alle $i = 1, \dots, L$.

### Hinweis
- Die Folie gibt nur die Fragestellung an. Eine Formel oder Lösung wird hier nicht genannt.

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slide 15 -->

## Urnenmodelle: Ziehen mit Zurücklegen

**Ansatz für ein Laplace-Experiment:**

1. Nummeriere die Kugeln $1, \dots, N$.
2. Kugeln $1, \dots, N_1$ haben Farbe 1, Kugeln $N_1 + 1, \dots, N_1 + N_2$ haben Farbe 2, usw.
3. Jedes Elementarereignis besteht aus einem Vektor $(j_1, \dots, j_n) \in \{1, \dots, N\}^n$.
4. $\Rightarrow$ Laplacemodell auf diesem Stichprobenraum.

**Merksatz:** Die Kugeln werden nummeriert. Ein Elementarereignis ist ein $n$-Tupel $(j_1, \dots, j_n)$ mit Einträgen aus $\{1, \dots, N\}$. Auf diesem Stichprobenraum liegt ein Laplacemodell vor.

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slide 16 -->

## Urnenmodelle: Ziehen mit Zurücklegen

### Formaler Rahmen

- Ergebnisraum: $\Omega = \{(j_1, \dots, j_n) \in \{1, \dots, N\}^n\} \implies |\Omega| = N^n$
- Ereignisraum: $\mathcal{A} = \mathcal{P}(\Omega)$
- Wahrscheinlichkeit eines Elementarereignisses: $P(\{(j_1, \dots, j_n)\}) = N^{-n}$
- Wahrscheinlichkeit eines Ereignisses $A$: $P(A) = |A| \times N^{-n}$

### Proposition (Multinomialverteilung)

Betrachte das obige Urnenmodell und sei $p_i = \frac{N_i}{N}$. Dann gilt:

$$
P(|\text{Farbe } i| = k_i,\ 1 \le i \le L) = \frac{n!}{k_1!\, k_2! \cdots k_L!} \times p_1^{k_1} \times \cdots \times p_L^{k_L}
$$

### Merksatz

- Der Multinomialkoeffizient $\frac{n!}{k_1!\, k_2! \cdots k_L!}$ steht vor dem Produkt $p_1^{k_1} \times \cdots \times p_L^{k_L}$.

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slide 17 -->

## Urnenmodelle: Ziehen mit Zurücklegen

- Ein wichtiger Spezialfall ist die **Binomialverteilung**. Hierbei ist $L = 2$.

### Korollar (Binomialverteilung)

Betrachte das obige Modell mit $L = 2$. Sei

$$p = \frac{N_1}{N}, \qquad q = 1 - p = \frac{N_2}{N}.$$

Dann gilt:

$$P(|\text{Farbe } 1| = k) = \binom{n}{k} \times p^{k} \times q^{\,n-k}$$

### Kernpunkte

- $L = 2$ ist der Spezialfall, der zur Binomialverteilung führt.
- $p = N_1/N$ und $q = 1 - p = N_2/N$.
- $P(|\text{Farbe } 1| = k)$ ist die Wahrscheinlichkeit, genau $k$ Kugeln der Farbe 1 zu erhalten.

## Urnenmodelle: Ziehen mit Zurücklegen <!-- slide 18 -->

## Urnenmodelle: Ziehen mit Zurücklegen

### Beispiel (Würfeln)

- Wir würfeln mit $5$ Würfeln.
- **Frage:** Wie groß ist die Wahrscheinlichkeit, genau zwei $4$er zu würfeln?

### Beispiel (Flugbuchung)

- Bekannt: Im Mittel stornieren oder verpassen $5\%$ aller Passagiere ihren Flug.
- Für einen Flug haben $200$ Personen Plätze gebucht.
- **Frage:** Wie hoch ist die Wahrscheinlichkeit, dass weniger als $180$ Personen auftauchen?

## Von der hypergeometrischen zur Binomialverteilung <!-- slide 19 -->

## Von der hypergeometrischen zur Binomialverteilung

**Ziel:** Zusammenhänge zwischen der hypergeometrischen Verteilung und der Binomialverteilung untersuchen.

**Vereinfachung:** $L = 2$

### Ausgangssituation (Urne)

- Urne mit $N$ Kugeln
- $N_1$ Kugeln sind schwarz
- $N - N_1$ Kugeln sind weiß
- Interessiert: Anzahl der schwarzen Kugeln, die man in $n$ Ziehungen erhält

### Binomialverteilung

- Die Wahrscheinlichkeiten hängen nur vom Verhältnis $\frac{N_1}{N}$ ab.
- Sie hängen **nicht** von den einzelnen Zahlen $N_1$ und $N$ ab.

### Hypergeometrische Verteilung

- Hier ist es **anders**: Die Wahrscheinlichkeiten hängen von $N_1$ und $N$ selbst ab.

### Grenzübergang (Kernaussage)

- Anzahl $N$ der Kugeln erhöhen, dabei fixieren: $p = \frac{N_1}{N}$ und $n$.
- Erwartung: Die Wahrscheinlichkeiten $P(|\text{weiß}| = k)$ nähern sich approximativ den Binomialwahrscheinlichkeiten an.

## Von der hypergeometrischen zur Binomialverteilung <!-- slide 20 -->

## Von der hypergeometrischen zur Binomialverteilung

### 1. Ausgangspunkt: Wahrscheinlichkeit für $k$ Elemente der Farbe 1

Gesucht ist $P(|\text{Farbe } 1| = k)$, also die Wahrscheinlichkeit, dass genau $k$ Elemente der Farbe 1 auftreten.

Ausgeschrieben mit Binomialkoeffizienten:

$$P(|\text{Farbe } 1| = k) = \frac{\binom{N_1}{k}\binom{N-N_1}{n-k}}{\binom{N}{n}}$$

Mit Fakultäten:

$$= \frac{\dfrac{N_1!}{k!\,(N_1-k)!}\cdot\dfrac{(N-N_1)!}{(n-k)!\,(N-N_1-n+k)!}}{\dfrac{N!}{n!\,(N-n)!}}$$

### 2. Umformung

$$= \binom{n}{k}\,\frac{N_1 \cdots (N_1-k+1)\,\cdot\,(N-N_1)\cdots(N-N_1-n+k+1)}{N \cdots (N-k+1)\,\cdot\,(N-k)\cdots(N-n+1)}$$

### 3. Grenzwerte für festes $k$ und $\ell$

Für jedes feste $k$ und $\ell$ gilt laut Folie:

$$\frac{N_1-\ell}{N-\ell} \to p \qquad\text{und}\qquad \frac{N-N_1-\ell}{N-k-\ell} \to (1-p)$$

### Hinweis

Die Folie gibt nicht an, unter welcher Bedingung (z. B. welcher Grenzübergang) diese Grenzwerte gelten. Das Ergebnis der Binomialverteilung wird auf dieser Folie nicht explizit ausgeschrieben.
