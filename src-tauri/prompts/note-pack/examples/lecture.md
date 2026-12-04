---
lecture: 3
tags: [algorithms]
---

# Binary search

<!--s1-->
<!--src:ai-->
Binary search finds a key in a sorted array by halving the range each step.

<!--s2-->
<!--src:ai-->
> [!definition] Invariant
> If the key is present, it lies in `a[lo..hi]`.

<!--src:ai-->
```pseudocode
while lo <= hi
    mid = (lo + hi) / 2
```

<!--src:ai-->
Cost: $O(\log n)$ comparisons, see [[Lecture 02#s5]].

<!--src:ai-->
Time cost of binary search :: $O(\log n)$
