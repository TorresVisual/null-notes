# WTH2

## coarse (5)

- **Laplace-Experimente** (4, 5, 6, 7): Ein Laplace-Experiment hat endlichen Ergebnisraum, in dem alle Elementarereignisse die gleiche Wahrscheinlichkeit besitzen, sodass P(A) = |A|/|Ω| gilt.
- **Urnenmodelle ohne Zurücklegen (hypergeometrische Verteilung)** (8, 9, 10, 11, 12): Beim Ziehen von n Kugeln ohne Zurücklegen aus einer Urne mit mehrfarbigen Kugeln ist die Wahrscheinlichkeit für k_i Kugeln der Farbe i durch Produkte von Binomialkoeffizienten gegeben (hypergeometrische Verteilung), modelliert als Laplace-Experiment auf n-Teilmengen. _needs: Laplace-Experimente_
- **Urnenmodelle mit Zurücklegen (Multinomial- und Binomialverteilung)** (13, 14, 15, 16, 17, 18): Beim Ziehen von n Kugeln mit Zurücklegen aus einer Urne ist die Wahrscheinlichkeit für k_i Kugeln der Farbe i durch die Multinomialverteilung gegeben, und für L = 2 durch die Binomialverteilung. _needs: Laplace-Experimente_
- **Grenzübergang von der hypergeometrischen zur Binomialverteilung** (19, 20, 21): Bei fixem n und N → ∞ mit N1/N → p nähern sich die hypergeometrischen Wahrscheinlichkeiten den Binomialwahrscheinlichkeiten mit Parameter p an. _needs: Urnenmodelle ohne Zurücklegen (hypergeometrische Verteilung); Urnenmodelle mit Zurücklegen (Multinomial- und Binomialverteilung)_
- **Diskrete Wahrscheinlichkeitsräume** (22, 23, 24, 25): Ein diskreter Wahrscheinlichkeitsraum besteht aus einem endlichen oder abzählbaren Ergebnisraum Ω mit einer Wahrscheinlichkeitsfunktion (PMF) (p_k), die nicht negativ ist und sich zu 1 summiert, wobei P(A) die Summe der p_k über ω_k in A ist. _needs: Laplace-Experimente_

## medium (15)

- **Laplace-Experiment** (4, 5): Ein Zufallsexperiment mit endlichem Stichprobenraum Ω={ω1,...,ωN}, bei dem jedes Elementarereignis dieselbe Wahrscheinlichkeit 1/N besitzt.
- **Laplace-Wahrscheinlichkeit** (4): Für ein Laplace-Experiment gilt für jedes Ereignis A: P(A) = |A|/|Ω|. _needs: Laplace-Experiment_
- **Wahl des richtigen Wahrscheinlichkeitsraums** (5, 6): Bei jeder Fragestellung muss der passende Wahrscheinlichkeitsraum (insbesondere ein geeignetes Ω) gewählt werden, wobei Laplace-Modelle oft durch Symmetrie motiviert sind. _needs: Laplace-Experiment_
- **Binomialkoeffizient** (11, 17): Die Anzahl der k-elementigen Teilmengen einer n-elementigen Menge ist (n über k) = n!/(k!(n−k)!), mit der Konvention (a über b) = 0 falls b > a.
- **Urnenmodell** (8, 9): Modell, bei dem Kugeln mit L≥2 Farben (Ni Kugeln der Farbe i, N = N1+...+NL) aus einer Urne gezogen werden, um Zufallsexperimente einheitlich abstrakt zu beschreiben.
- **Ziehen ohne Zurücklegen** (9, 10, 11): Im Urnenmodell werden n Kugeln ohne Zurücklegen gezogen; ein Elementarereignis ist eine n-elementige Teilmenge von {1,...,N} mit |Ω| = (N über n). _needs: Urnenmodell; Laplace-Experiment; Binomialkoeffizient_
- **Hypergeometrische Verteilung** (11, 12): Beim Ziehen ohne Zurücklegen gilt P(|Farbe i| = ki für alle i) = (N1 über k1)·...·(NL über kL) / (N über n). _needs: Ziehen ohne Zurücklegen_
- **Ziehen mit Zurücklegen** (14, 15, 16): Im Urnenmodell werden n Kugeln mit Zurücklegen gezogen; ein Elementarereignis ist ein Vektor (j1,...,jn) ∈ {1,...,N}^n mit |Ω| = N^n. _needs: Urnenmodell; Laplace-Experiment_
- **Multinomialverteilung** (16): Beim Ziehen mit Zurücklegen gilt mit pi = Ni/N: P(|Farbe i| = ki für alle i) = n!/(k1!·...·kL!) · p1^k1·...·pL^kL. _needs: Ziehen mit Zurücklegen; Binomialkoeffizient_
- **Binomialverteilung** (17, 23): Der Spezialfall L=2 der Multinomialverteilung: P(|Farbe 1| = k) = (n über k)·p^k·q^(n−k) mit p=N1/N und q=1−p; sie definiert eine parametrische Familie von PMFs auf {0,...,n}. _needs: Multinomialverteilung_
- **Diskreter Wahrscheinlichkeitsraum (endlicher Stichprobenraum)** (22): Ist Ω endlich und sind pk ≥ 0 mit Summe pk = 1, so ist durch P(A) = Summe der pk für ωk in A ein Wahrscheinlichkeitsmaß und (Ω, P(Ω), P) ein Wahrscheinlichkeitsraum definiert.
- **Wahrscheinlichkeitsfunktion (PMF)** (22): Die Folge (pk) der Einzelwahrscheinlichkeiten eines diskreten Wahrscheinlichkeitsraums, die nicht negativ sind und sich zu 1 summieren, heißt Wahrscheinlichkeitsfunktion (PMF). _needs: Diskreter Wahrscheinlichkeitsraum (endlicher Stichprobenraum)_
- **Diskrete Gleichverteilung** (23): Auf einem Laplace-Experiment mit pk = 1/|Ω| für alle k heißt die Verteilung diskrete Gleichverteilung auf Ω. _needs: Wahrscheinlichkeitsfunktion (PMF); Laplace-Experiment_
- **Abzählbarer Wahrscheinlichkeitsraum** (25): Ist Ω = {ω1, ω2, ...} abzählbar unendlich und sind pk ≥ 0 mit Summe pk = 1, so definiert P(A) = Summe der pk für ωk in A einen Wahrscheinlichkeitsraum. _needs: Diskreter Wahrscheinlichkeitsraum (endlicher Stichprobenraum)_
- **Poisson-artiger Grenzübergang von Hypergeometrischer zu Binomialverteilung** (19, 20, 21): Ist n fix, N→∞ und N1/N→p, so konvergiert die hypergeometrische Wahrscheinlichkeit P(|Farbe 1| = k) gegen die Binomialwahrscheinlichkeit (n über k)·p^k·(1−p)^(n−k). _needs: Hypergeometrische Verteilung; Binomialverteilung_

## fine (53)

- **Laplace-Experiment** (4): Ein Experiment mit Ω = {ω1, …, ωN}, 1 ≤ N < ∞, bei dem jedes Elementarereignis dieselbe Wahrscheinlichkeit besitzt.
- **Normierungsaxiom** (4): Das Axiom (N) verlangt P(Ω) = 1.
- **Additivitätsaxiom** (4): Axiom (A) erlaubt es, P(Ω) als Summe der Elementarwahrscheinlichkeiten P(ωi) zu schreiben. _needs: Normierungsaxiom_
- **Elementarwahrscheinlichkeit im Laplace-Experiment** (4): Im Laplace-Experiment gilt P(ω) = 1/N für alle ω ∈ Ω, da N gleich große Summanden die 1 ergeben. _needs: Laplace-Experiment; Normierungsaxiom; Additivitätsaxiom_
- **Laplace-Formel** (4): Für ein Ereignis A im Laplace-Experiment gilt P(A) = |A| / |Ω|. _needs: Elementarwahrscheinlichkeit im Laplace-Experiment_
- **Potenzmenge als Ereignisraum** (11, 16, 22, 25): Als Ereignisraum wird A = P(Ω), also die Potenzmenge von Ω, gewählt.
- **Modellierung durch Symmetrie** (5): Viele Fragestellungen und stochastische Modelle lassen sich auf Laplace-Experimente zurückführen oder durch Symmetrie motivieren. _needs: Laplace-Experiment_
- **Wahl des richtigen Wahrscheinlichkeitsraums** (5): Für jede Fragestellung muss der passende Wahrscheinlichkeitsraum gewählt werden. _needs: Laplace-Formel_
- **Augenzahl-Ereignis A_k beim Zweiwürfeln** (6): Beim Würfeln mit zwei Würfeln wird das Ereignis A_k = {ω : Augenzahl = k} beschrieben und P(A5) berechnet. _needs: Laplace-Formel; Wahl des richtigen Wahrscheinlichkeitsraums_
- **Urnenmodell** (8): Reale Zufallsexperimente werden zur Vereinheitlichung in das Ziehen von Kugeln aus einer Urne übersetzt.
- **Urnenmodell mit L Farben** (9, 14): Eine Urne enthält N_i Kugeln der Farbe i (L ≥ 2 Farben) mit N = N1 + … + NL Kugeln insgesamt. _needs: Urnenmodell_
- **Ziehen ohne Zurücklegen** (9): Es werden n Kugeln mit 1 ≤ n ≤ N ohne Zurücklegen aus der Urne gezogen. _needs: Urnenmodell mit L Farben_
- **Ziehen mit Zurücklegen** (14): Es werden n ≥ 1 Kugeln gezogen, wobei jede Kugel nach dem Ziehen wieder zurückgelegt wird. _needs: Urnenmodell mit L Farben_
- **Nummerierung der Urnenkugeln** (10, 15): Die Kugeln werden nummeriert 1, …, N, wobei die Kugeln 1 bis N1 Farbe 1 haben, N1+1 bis N1+N2 Farbe 2 usw. _needs: Urnenmodell mit L Farben_
- **Stichprobenraum ohne Zurücklegen** (10, 11): Jedes Elementarereignis besteht aus einer n-elementigen Teilmenge {j1, …, jn} von {1, …, N}. _needs: Ziehen ohne Zurücklegen; Laplace-Experiment; Nummerierung der Urnenkugeln_
- **Stichprobenraum mit Zurücklegen** (15, 16): Jedes Elementarereignis ist ein Vektor (j1, …, jn) ∈ {1, …, N}^n. _needs: Ziehen mit Zurücklegen; Laplace-Experiment; Nummerierung der Urnenkugeln_
- **Unterschied der Stichprobenräume** (10, 15): Ohne Zurücklegen sind Elementarereignisse ungeordnete Teilmengen, mit Zurücklegen geordnete Vektoren. _needs: Stichprobenraum ohne Zurücklegen; Stichprobenraum mit Zurücklegen_
- **Binomialkoeffizient** (11): Der Binomialkoeffizient ist binom(N, n) = N! / (n! (N−n)!).
- **Konvention für den Binomialkoeffizienten** (11): Es gilt binom(a, b) = 0, falls b > a. _needs: Binomialkoeffizient_
- **Mächtigkeit ohne Zurücklegen** (11): Beim Ziehen ohne Zurücklegen gilt |Ω| = binom(N, n). _needs: Stichprobenraum ohne Zurücklegen; Binomialkoeffizient_
- **Mächtigkeit mit Zurücklegen** (16): Beim Ziehen mit Zurücklegen gilt |Ω| = N^n. _needs: Stichprobenraum mit Zurücklegen_
- **Wahrscheinlichkeit eines Elementarereignisses ohne Zurücklegen** (11): Beim Ziehen ohne Zurücklegen gilt P({j1, …, jn}) = 1 / binom(N, n). _needs: Mächtigkeit ohne Zurücklegen; Laplace-Formel_
- **Wahrscheinlichkeit eines Elementarereignisses mit Zurücklegen** (16): Beim Ziehen mit Zurücklegen gilt P({(j1, …, jn)}) = N^(−n). _needs: Mächtigkeit mit Zurücklegen; Laplace-Formel_
- **Hypergeometrische Verteilung** (11): Beim Ziehen ohne Zurücklegen gilt P(|Farbe i| = ki für alle i) = Produkt von binom(Ni, ki) geteilt durch binom(N, n). _needs: Ziehen ohne Zurücklegen; Mächtigkeit ohne Zurücklegen; Konvention für den Binomialkoeffizienten_
- **Lotto-Beispiel 6 aus 45** (12): Die Wahrscheinlichkeit für 4 richtige Zahlen und für einen Lotto-Sechser bei 6 aus 45 Zahlen wird mit der hypergeometrischen Verteilung berechnet. _needs: Hypergeometrische Verteilung_
- **Fragenkatalog-Beispiel** (12): Wahrscheinlichkeit, bei 5 aus 32 Fragen mit 20 gelernten mindestens 3 richtige zu haben. _needs: Hypergeometrische Verteilung_
- **Fischteich-Beispiel** (7): Wahrscheinlichkeit, beim Fang von 5 Fischen aus 100 Forellen und 50 Karpfen nur Forellen zu fangen. _needs: Hypergeometrische Verteilung_
- **Bridge-Beispiel** (7): Wahrscheinlichkeit, bei 5 Karten genau 2 Asse, 2 Könige und 1 Dame zu haben, als Urnenmodell mit mehreren Farben. _needs: Hypergeometrische Verteilung_
- **Abhängigkeit der Hypergeometrie von N1 und N** (19): Hypergeometrische Wahrscheinlichkeiten hängen von den absoluten Zahlen N1 und N ab, nicht nur vom Verhältnis N1/N. _needs: Hypergeometrische Verteilung_
- **Multinomialkoeffizient** (16): Der Multinomialkoeffizient ist n! / (k1! · k2! · … · kL!).
- **Anteile pi = Ni / N** (16): Im Urnenmodell mit Zurücklegen bezeichnet pi = Ni / N den Anteil der Kugeln mit Farbe i. _needs: Urnenmodell mit L Farben_
- **Multinomialverteilung** (16): Beim Ziehen mit Zurücklegen gilt P(|Farbe i| = ki für alle i) = (n! / (k1! · … · kL!)) × p1^k1 × … × pL^kL. _needs: Multinomialkoeffizient; Anteile pi = Ni / N; Wahrscheinlichkeit eines Elementarereignisses mit Zurücklegen_
- **Binomialverteilung (L=2)** (17): Der Spezialfall L = 2 der Multinomialverteilung ist die Binomialverteilung mit p = N1/N und q = 1 − p. _needs: Multinomialverteilung_
- **Binomialformel** (17): Es gilt P(|Farbe 1| = k) = binom(n, k) × p^k × q^(n−k). _needs: Binomialverteilung (L=2); Binomialkoeffizient_
- **Würfel-Beispiel 5 Würfel** (18): Die Wahrscheinlichkeit, mit 5 Würfeln genau zwei 4er zu würfeln, wird mit der Binomialformel berechnet. _needs: Binomialformel_
- **Flugbuchung-Beispiel** (18, 21): Wahrscheinlichkeit, dass bei 200 gebuchten Plätzen und 5% Ausfällen weniger als 180 Personen auftauchen. _needs: Binomialformel_
- **Abhängigkeit der Binomialwahrscheinlichkeiten vom Verhältnis** (19): Binomialwahrscheinlichkeiten hängen nur vom Verhältnis N1/N ab, nicht von den absoluten Zahlen N1 und N. _needs: Binomialverteilung (L=2)_
- **Grenzübergang hypergeometrisch zu binomial** (19, 21): Bei fixem n, N → ∞ und N1/N → p nähern sich hypergeometrische Wahrscheinlichkeiten den Binomialwahrscheinlichkeiten an. _needs: Hypergeometrische Verteilung; Binomialverteilung (L=2)_
- **Umformung der hypergeometrischen Wahrscheinlichkeit** (20): P(|Farbe 1| = k) lässt sich als binom(n, k) mal Quotient fallender Produkte N1(N1−1)…(N1−k+1)(N−N1)…(N−N1−n+k+1) durch N(N−1)…(N−n+1) schreiben. _needs: Hypergeometrische Verteilung_
- **Grenzwertbedingungen für fixe k und l** (20): Für fixe k, l gilt (N1 − l)/(N − l) → p und (N − N1 − l)/(N − k − l) → 1 − p. _needs: Grenzübergang hypergeometrisch zu binomial_
- **Grenzwertformel der Hypergeometrie** (21): Für fixes n, N → ∞ und N1/N → p gilt P(|Farbe 1| = k) → binom(n, k) p^k (1−p)^(n−k) für 0 ≤ k ≤ n. _needs: Grenzübergang hypergeometrisch zu binomial; Binomialformel_
- **Binomialmodell bei großem N** (21): Bei sehr großem N darf das Ziehen ohne Zurücklegen (Passagiere) durch das Binomialmodell approximiert werden. _needs: Grenzwertformel der Hypergeometrie; Flugbuchung-Beispiel_
- **Endlicher diskreter Wahrscheinlichkeitsraum** (22): Für endliches Ω mit nichtnegativen pk und Summe der pk gleich 1 wird P(A) als Summe der pk über ωk ∈ A definiert. _needs: Potenzmenge als Ereignisraum_
- **Wahrscheinlichkeitsfunktion (PMF)** (22): Die Folge (pk) der Wahrscheinlichkeiten der Elementarereignisse heißt Wahrscheinlichkeitsfunktion (PMF). _needs: Endlicher diskreter Wahrscheinlichkeitsraum_
- **Wahrscheinlichkeitsraum als Tripel** (22, 25): Das Tripel (Ω, P(Ω), P) definiert einen Wahrscheinlichkeitsraum. _needs: Wahrscheinlichkeitsfunktion (PMF); Potenzmenge als Ereignisraum_
- **Diskrete Gleichverteilung** (23): Im Laplace-Experiment mit pk = 1/|Ω| spricht man von der diskreten Gleichverteilung auf Ω. _needs: Wahrscheinlichkeitsfunktion (PMF); Laplace-Experiment_
- **Binomial-PMF auf {0, …, n}** (23): Die Binomialwahrscheinlichkeiten pk = binom(n, k) p^k (1−p)^(n−k) für k = 0, …, n bilden direkt eine PMF auf Ω = {0, …, n}. _needs: Wahrscheinlichkeitsfunktion (PMF); Binomialformel_
- **Parametrische Familie von PMFs** (23): Für jedes p ∈ (0, 1) definiert die Binomial-PMF eine PMF, wodurch irrationale p möglich sind. _needs: Binomial-PMF auf {0, …, n}_
- **Summe zweier Würfel als PMF** (24): Die Verteilung der Augensumme zweier Würfel wird mit Ω = {2, …, 12} als PMF bestimmt. _needs: Wahrscheinlichkeitsfunktion (PMF)_
- **Lotto-PMF der richtigen Zahlen** (24): Die Anzahl richtiger Zahlen beim Lotto 6 aus 45 wird mit Ω = {0, …, 6} als PMF modelliert. _needs: Wahrscheinlichkeitsfunktion (PMF); Hypergeometrische Verteilung_
- **Abzählbarer Stichprobenraum** (25): Für Ω = {ω1, ω2, …} mit nichtnegativen pk und Summe über k ≥ 1 gleich 1 wird P(A) als Summe der pk über ωk ∈ A definiert. _needs: Wahrscheinlichkeitsfunktion (PMF)_
- **Tore-Beispiel im Fußball** (25): Die Anzahl der Tore wird mit Ω = {0, 1, 2, …} modelliert, mit pk = P(|Tor| = k). _needs: Abzählbarer Stichprobenraum_
- **Endlicher versus abzählbarer Stichprobenraum** (22, 25): Im endlichen Fall läuft die Summe der pk über endlich viele Elementarereignisse, im abzählbaren Fall über k ≥ 1 mit unendlich vielen Termen. _needs: Endlicher diskreter Wahrscheinlichkeitsraum; Abzählbarer Stichprobenraum_
