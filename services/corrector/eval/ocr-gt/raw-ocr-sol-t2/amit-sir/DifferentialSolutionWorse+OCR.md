# DifferentialSolutionWorse+OCR

Source: `DifferentialSolutionWorse.pdf`  
Paper: amit-sir  
Pages: 8

---

[TEXT q=?]Name - Tanishka sharma
Class - 12th
22/6    Test[/TEXT]
[TEXT q=1]1. Given, x = a cos³t    y = a sin³t
D.B.S    D.B.S
 dx/dt = a·3cos²t dcost/dt    dy/dt = a 3sin²t dsint/dt
 dx/dt = 3a cos²t · sint — ①    dy/dt = 3a sin²t (-cost)
 dy/dt = -3a sin²t cost — ②
 dividing ② by ①
 (dy/dt)/(dx/dt) = -3a sin²t cost/(3a cos²t sint)
 dy/dx = -sint/cost = -tant
At t = 3π/4    45
[STRIKE]-tant =[ENDSTRIKE] -tan 3π/4 = -(-1)    3×180/4
= 1    135
ⓓ    180-45[/TEXT]
[TEXT q=2]2. Given
 y = 1/(1+x^(a-b)+x^(c-b)) + 1/(1+x^(b-c)+x^(a-c)) + 1/(1+x^(b-a)+x^(c-a))
To find dy/dx[/TEXT]

[TEXT q=?]y = 1/(1 + x^a/x^b + x^c/x^b) + 1/(1 + x^b/x^c + x^a/x^c) + 1/(1 + x^b/x^a + x^c/x^a)
y = x^b/(x^a + x^b + x^c) + x^c/(x^a + x^b + x^c) + x^a/(x^a + x^b + x^c)
y = (x^a + x^b + x^c)/(x^a + x^b + x^c)
y = 1
D.B.S
dy/dx = 0    (b)[/TEXT]
[TEXT q=3]3 Given x√(1+y) + y√(1+x) = 0    [STRIKE]y = 0[ENDSTRIKE]
To Show dy/dx = -1/(x+1)^2    √(1+y) = -y√(1+x)/x
[STRIKE]u + v = 0[ENDSTRIKE]    [STRIKE]where u = x√(1+y), v = y√(1+x)[ENDSTRIKE]
D.B.S
d(x√(1+y))/dx + d(y√(1+x))/dx = [STRIKE]a[ENDSTRIKE] 0
[STRIKE]dy√(1[unclear])[ENDSTRIKE]    [STRIKE]d y d√(1[unclear])[ENDSTRIKE]
y [STRIKE]=[ENDSTRIKE] x d√(1+y)/dx + (√(1+y)) dx/dx + y d√(1+x)/dx + √(1+x) dy/dx[/TEXT]

[TEXT q=?]x/(2√(1+y)) dy/dx + √(1+y) + y/(2√(1+x)) + √(1+x) dy/dx = 0
dy/dx [x/(2√(1+y)) + √(1+x)] = -√(1+y) - y/(2√(1+x))
dy/dx [(x + 2√(1+x)√(1+y))/(2√(1+y))] = (-2√(1+y)√(1+x) - y)/(2√(1+x))
dy/dx = -(2√(1+y)√(1+x) + y) · [STRIKE]2[ENDSTRIKE]√(1+y)/[(x + 2√(1+x)√(1+y)) · [STRIKE]2[ENDSTRIKE]√(1+x)][/TEXT]
[TEXT q=4]Q4 Given y = x log(x/(a+bx))
To prove x³ d²y/dx² = (x dy/dx - y)²
Sol y = x log(x/(a+bx))
y = x [log {x - log(a-bx)]
∴ D.B.S w.r.t x
dy/dx = x · d/dx [log x - log(a+bx)]
+ (log x - log(a-bx)) [STRIKE]dx[ENDSTRIKE]/[STRIKE]dx[ENDSTRIKE]
dy/dx = [STRIKE]x[ENDSTRIKE] · 1/[STRIKE]x[ENDSTRIKE] - (x · [unclear])/(a-bx) · (-b)
+ (log x - log(a-bx))[/TEXT]

[TEXT q=?]

1/2
(1 - [STRIKE]2[ENDSTRIKE])/2  -1/2
Given
x = √(a^(sin^-1 t))                 y = √(a^(cos^-1 t))
To show: dy/dx = -y/x
→ D.B.S
dx/dt = d(a^(sin^-1 t))^(1/2)/dt
dx/dt = 1/2 · (a^(sin^-1 t))^(-1/2) · d a^(sin^-1 t)/dt
dx/dt = 1/(2√(a^(sin^-1 t))) · [STRIKE]d[ENDSTRIKE] a^(sin^-1 t) · log a · d sin^-1 t/dt
dx/dt = log a/(2√(a^(sin^-1 t)) · (a^(sin^-1 t))^-1) · 1/√(1-x²)
dx/dt = log a/(2 · [STRIKE]a[ENDSTRIKE](a^(sin^-1 t))^(3/2)) · 1/√(1-x²)                 3/2
dx/dt = log a/(2(a^(sin^-1)) · √(a^(sin^-1 t))) · 1/√(1-x²)                 [STRIKE](1+2)/2[ENDSTRIKE]
                                                                                 1/2 + 1
                                                                 (1)
Now, y = √(a^(cos^-1 t))
D.B.S
dy/dt = d(a^(cos^-1 t))^(1/2)/dt
dy/dt = a^(cos^-1 t)/(2√(a^(cos^-1 t))) · log a · d cos^-1 t/dt[/TEXT]

[TEXT q=?]

ime =
dy/dt = log a / (2·(a^(cos^-1 t))^(3/2)) · (−1/√(1−x²))
dy/dt = log a / (2a^(cos^-1 t) √([STRIKE]cos^-1 t[ENDSTRIKE] a^(cos^-1 t))) · (−1/√(1−x²)) — ②
Dividing ② by ①
(dy/[STRIKE]dt[ENDSTRIKE])/(dx/[STRIKE]dt[ENDSTRIKE]) = ([STRIKE]log a[ENDSTRIKE] / ([STRIKE]2[ENDSTRIKE]a^(cos^-1 t) √(a^(cos^-1 t))) · [STRIKE](1/√(1−x²))[ENDSTRIKE]) / ([STRIKE]log a[ENDSTRIKE] / ([STRIKE]2[ENDSTRIKE]a^(sin^-1 t) √(a^(sin^-1 t))) · [STRIKE]−(1/√(1−x²))[ENDSTRIKE])
dy/dx = −a^(sin^-1 t) √(a^(sin^-1 t)) / (a^(cos^-1 t) √(a^(cos^-1 t)))
dy/dx = −a^(sin^-1 t−cos^-1 t) √(a^(sin^-1 t)) / √(a^(cos^-1 t))
dy/dx = −a^0 √(a^(sin^-1 t)) / √(a^(cos^-1 t)) [STRIKE]cos^-1 t[ENDSTRIKE]
dy/dx = −y/x (from Given)[/TEXT]

[TEXT q=6]6 Given (x-a)² + (y-b)² = c²
To Prove. [1 + (dy/dx)²]^(3/2)/(d²y/dx²) is constant &
independent of
r    a & b
(x-a)² + (y-b)² = c²
x² + a² - 2ax + y² + b² - 2by = c²
[STRIKE]D.B.S w.r.t x[ENDSTRIKE][/TEXT]

[TEXT q=7]
7- Given e^y = y^x
To show (dy/dx)^2 = (log y)^2/(log y - 1)
n                 e^y = y^x
taking log on both sides
log e^y = log y^x
log e^y = x log y.
D.B.S w.r.t y
d(log e^y)/dy = [STRIKE]d[ENDSTRIKE] x d(log y)/dy + log y · dx/dy
1/e^y [STRIKE][unclear][unclear][ENDSTRIKE] d(e^y)/dy = x/y + log y · dx/dy
1/[STRIKE]e^y[ENDSTRIKE] · [STRIKE]e^y[ENDSTRIKE] = x/y + log y · dx/dy
[STRIKE][unclear][ENDSTRIKE] [STRIKE][unclear][ENDSTRIKE] 1 = (x + y log y dx/dy)/y
y = x + y log y dx/dy
y - x = y log y dx/dy[/TEXT]

[TEXT q=?]

(y - x)/(y log y) = dx/dy
[STRIKE]So[ENDSTRIKE] Reciprocating both sides
(y log y)/(y - x)[/TEXT]
