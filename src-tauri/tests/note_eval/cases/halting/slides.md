<!--s1-->
# The halting problem

A program **H** decides halting if H(P, x) returns 1 when P halts on x and 0 otherwise.

<!--s2-->
Theorem: no such H exists. Proof by diagonalisation: build D(P) that loops if H(P, P) = 1 and halts if H(P, P) = 0. Then D(D) halts iff it does not halt.

<!--s3-->
Rice's theorem: every non-trivial semantic property of programs is undecidable. Example: "does P output 42?"
