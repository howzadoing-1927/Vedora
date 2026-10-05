# DifferentialSolutionBetter+OCR

Source: `DifferentialSolutionBetter.pdf`  
Paper: amit-sir  
Pages: 8

---

[TEXT q=?]Pradeep
Solution[/TEXT]
[TEXT q=1]Q1. x = a cos³t    y = a sin³t
dx/dt = 3a cos²t sin t    dy/dt = 3a sin²t cos t
dy/dx = ([STRIKE]3a[ENDSTRIKE] sin²t [STRIKE]cos t[ENDSTRIKE])/([STRIKE]3a[ENDSTRIKE] cos²t [STRIKE]sin t[ENDSTRIKE]) = tan t
at t = 3π/4
dy/dx = tan(3π/4) = tan(π - π/4) = -tan(π/4)
= -1
Option (a) is correct[/TEXT]
[TEXT q=2]Q2. y = 1/(1 + x^(a-b) + x^(c-b)) + 1/(1 + x^(b-c) + x^(a-c))
+ 1/(1 + x^(b-a) + x^(c-a))
y = 1/(1 + x^a/x^b + x^c/x^b) + 1/(1 + x^b/x^c + x^a/x^c) + 1/(1 + x^b/x^a + x^c/x^a)
y = x^b/(x^b + x^a + x^c) + x^c/(x^c + x^b + x^a) + x^a/(x^a + x^b + x^c)[/TEXT]

[TEXT q=?]y = (x^a + x^b + x^c)/(x^a + x^b + x^c)
y = 1
dy/dx = 0    option (b) is correct[/TEXT]
[TEXT q=3]Q3. x√(1+y) + y√(1+x) = 0
x√(1+y) = -y√(1+x)
S.B.S
x²(1+y) = y²(1+x)
x² + x²y = y² + y²x
(x²-y²) + (x²y-y²x) = 0
(x+y)(x-y) + xy(x-y) = 0
(x-y)(x+y+xy) = 0
Either x-y = 0    OR x+y+xy = 0
x = y    x+y(1+x) = 0
Rejected (∵ given    y(1+x) = -x
x ≠ y)    y = -x/(1+x)[/TEXT]

[TEXT q=?]y = -x/(1+x)
D. B S
dy/dx = -[(1+x) - x]/(1+x)²
dy/dx = -1/(1+x)² proved.[/TEXT]
[TEXT q=4]Q4. y = x log(x/(a+bx))
y/x = log(x/(a+bx))
y/x = log x - log(a+bx)
D. B S
(x dy/dx - y)/x² = 1/x - b/(a+bx)
(x dy/dx - y)/x² = (a+[STRIKE]b[ENDSTRIKE]x-[STRIKE]b[ENDSTRIKE]x)/(x(a+bx))[/TEXT]

[TEXT q=?]

Mult. both sides by x²
x³ d²y/dx² = a²x²/(a+bx)²
,, = (ax/(a+bx))²
,, = (x dy/dx − y)² (using eq ①)[/TEXT]

[TEXT q=?]Pradeep[/TEXT]
[TEXT q=5]Q5  x = √(a^(sin⁻¹ t))    y = √(a^(cos⁻¹ t))
S B S
x² = a^(sin⁻¹ t) — (1)
2x dx/dt = a^(sin⁻¹ t) log a · 1/√(1-t²)
2[STRIKE]x[ENDSTRIKE] dx/dt = x[STRIKE]²[ENDSTRIKE] log a/√(1-t²) (using eq. (1))
dx/dt = x log a/(2√(1-t²))
Now y = √(a^(cos⁻¹ t))
S. B. S
y² = a^(cos⁻¹ t) — (2)
2y dy/dt = a^(cos⁻¹ t) log a (-1/√(1-t²))
2[STRIKE]y[ENDSTRIKE] dy/dt = -y[STRIKE]²[ENDSTRIKE] log a/√(1-t²) (using eq. (2))
dy/dt = -y log a/(2√(1-t²))[/TEXT]

[TEXT q=?]dy/dx = (-y [STRIKE]log a[ENDSTRIKE] / ([STRIKE]2√(1-t²)[ENDSTRIKE])) / (x [STRIKE]log a[ENDSTRIKE] / ([STRIKE]2√(1-t²)[ENDSTRIKE]))
dy/dx = -y/x.[/TEXT]
[TEXT q=6]Q6 (x-a)² + (y-b)² = c² — ①
D.B.S
2(x-a) + 2(y-b) dy/dx = 0
(x-a) + (y-b) dy/dx = 0
(y-b) dy/dx = -(x-a)
dy/dx = -(x-a)/(y-b) — ②
Again D.B.S
d²y/dx² = -[ ((y-b) - (x-a) dy/dx)/(y-b)²[/TEXT]

[TEXT q=?]

Pradeep
d²y/dx² = -[(y-b) + (x-a)²/(y-b)]/(y-b)² (using eq. ②)
d²y/dx² = -[(y-b)² + (x-a)²]/(y-b)³
d²y/dx² = -c²/(y-b)³ (using eq ①) — ③
From
[1 + (dy/dx)²]^(3/2)/(d²y/dx²) = [1 + (x-a)²/(y-b)²]^(3/2)/[-c²/(y-b)³] (using ② & ③)
= [((y-b)² + (x-a)²)/(y-b)²]^(3/2)/[-c²/(y-b)³]
= [c[STRIKE]²[ENDSTRIKE]/(y-b)[STRIKE]²[ENDSTRIKE]]^(3/[STRIKE]2[ENDSTRIKE])/[-c²/(y-b)[STRIKE]³[ENDSTRIKE]] = [c³/(y-b)³]/[-c²/(y-b)³] = -c[/TEXT]

[TEXT q=7](7) e^y = y^x
Taking log
log e^y = log y^x
y log e = x log y
y = x log y (∵ log e = 1)
x = y/(log y)
dx/dy = (log y - [STRIKE]y[ENDSTRIKE] · 1/[STRIKE]y[ENDSTRIKE])/(log y)^2
dx/dy = (log y - 1)/(log y)^2
dy/dx = (log y)^2/(log y - 1)[/TEXT]
