# DifferentialSolutionWorse+OCR

Source: `DifferentialSolutionWorse.pdf`  
Paper: amit-sir  
Pages: 8

Correct the OCR below. Keep `[DIAGRAM]` and `[STRIKE]` markers.

---

File 1: DifferentialSolutionWorse-page-1-preprocessed.png
[TEXT q=?]
22/6
Name - Tanishka Shauma
Class - 12th
Test
[/TEXT]
[TEXT q=1]
1.
Given  \(x = a\cos^{3} t\)        \(y = a\sin^{3} t\)
D.B.S                    O.B.S

dx/dt = a.3cos^2 t . dcos t/dt        dy/dt = a 3sin^2 t d sin t/dt

dx/dt = 3a cos^2 t . sin t   (1)        dy/dt = 3a sin^2 t(-cos t)

dy/dt = -3a sin^2 t cos t   (2)

dividing (2) by (1)

dy/dt / dx/dt = -3a sin^2 t cos t / 3a cos^2 t sin t

dy/dx = - sin t / cos t = - tan t

At t = 3π/4

dy/dx = -tan 3π/4 = -(-1)
= 1
SELECTED: D
[/TEXT]
[TEXT q=2]
2. Given

y = \frac{1}{1 + x^{a-b} + x^{c-b}} + \frac{1}{1 + x^{b-c} + x^{a-c}} + \frac{1}{1 + x^{b-a} + x^{c-a}}

To find dy/dx
[/TEXT]

File 2: DifferentialSolutionWorse-page-2-preprocessed.png
[TEXT q=2]
y = \frac{1}{1 + \frac{x^a}{x^b} + \frac{x^c}{x^b}} + \frac{1}{1 + \frac{x^b}{x^c} + \frac{x^a}{x^c}} + \frac{1}{1 + \frac{x^c}{x^a} + \frac{x^b}{x^a}}
y = \frac{x^b}{x^a+x^b+x^c} + \frac{x^c}{x^a+x^b+x^c} + \frac{x^a}{x^a+x^b+x^c}
y = \frac{x^a + x^b + x^c}{x^a + x^b + x^c}
y = 1
D.B.S
dy/dx = 0
b)
[/TEXT]
[TEXT q=3]
3 given x\sqrt{1+y} + y\sqrt{1+x} = 0    y\ne 0
To show dy/dx = - \frac{1}{(x+1)^2}
u + v = 0
D.B.S
dx\sqrt{1+y} + dy\sqrt{1+x} = 0
x d\sqrt{1+y}/dx + (\sqrt{1+y}) dx/dx + y d\sqrt{1+x}/dx + \sqrt{1+x} dy/dx
[/TEXT]

File 3: DifferentialSolutionWorse-page-3-preprocessed.png
[TEXT q=3]
\(\frac{x}{2\sqrt{1+y}}\frac{dy}{dx}+\sqrt{1+y}+\frac{y}{2\sqrt{1+x}}+\sqrt{1+x}\frac{dy}{dx}=0\)
\(\frac{dy}{dx}\left[\frac{x}{2\sqrt{1+y}}+\sqrt{1+x}\right]=-\sqrt{1+y}-\frac{y}{2\sqrt{1+x}}\)
\(\frac{dy}{dx}\left[\frac{x+2\sqrt{1+x}\sqrt{1+y}}{2\sqrt{1+y}}\right]=\frac{-2\sqrt{1+y}\sqrt{1+x}-y}{2\sqrt{1+x}}\)
\(\frac{dy}{dx}=-\frac{(2\sqrt{1+y}\sqrt{1+x}+y).x\sqrt{1+y}}{(x+2\sqrt{1+x}\sqrt{1+y}).x\sqrt{1+y}}\)
[/TEXT]
[TEXT q=4]
Q4 Given \(y=x\log\left(\frac{x}{a+bx}\right)\)
To prove \(x^{3}\frac{d^{2}y}{dx^{2}}=(x\frac{dy}{dx}-y)^{2}\)
sol
\(y=x\log\left(\frac{x}{a+bx}\right)\)
\(y=x\left[\log\left\{\frac{x}{a-bx}\right\}\right]\)
. D.B.S wit x
\(\frac{dy}{dx}=x\cdot \frac{d[\log x-\log(a-bx)]}{dx}\)
\(+ (\log x-\log(a-bx))\frac{dx}{dx}\)
\(\frac{dy}{dx}=x\cdot \frac{1}{x}-x\cdot \frac{1}{a-bx}\cdot(-b)\)
\(+ (\log x-\log(a-bx))\)
[/TEXT]

File 4: DifferentialSolutionWorse-page-4-preprocessed.png
[TEXT q=?]
1/2
1 - 1/2
2
[/TEXT]
[TEXT q=5]
. Given
x = \sqrt{a^{\sin^{-1} t}}      y = \sqrt{a^{\cos^{-1} t}}
To show: \(\frac{dy}{dx} = -\frac{y}{x}\)
→ D.B.S
\(\frac{dx}{dt} = \frac{d}{dt}(a^{\sin^{-1} t})^{\frac{1}{2}}\)

\(\frac{dx}{dt} = \frac{1}{2}(a^{\sin^{-1} t})^{-\frac{1}{2}} . \frac{d a^{\sin^{-1} t}}{dt}\)

\(\frac{dx}{dt} = \frac{1}{2\sqrt{a^{\sin^{-1} t}}} . a^{\sin^{-1} t} . log a . \frac{d\sin^{-1} t}{dt}\)

\(\frac{dx}{dt} = \frac{log a}{2\sqrt{a^{\sin^{-1} t}} . (a^{\sin^{-1} t})^{-1}} \frac{1}{\sqrt{1-x^2}}\)

\(\frac{dx}{dt} = \frac{log a}{2.(a^{\sin^{-1} t})^{\frac{3}{2}}} \frac{1}{\sqrt{1-x^2}}\)

\(\frac{dx}{dt} = \frac{log a}{2.(a^{\sin^{-1} t})\sqrt{a^{\sin^{-1} t}}} \frac{1}{\sqrt{1-x^2}} \ (1)\)

Now, \(y = \sqrt{a^{\cos^{-1} t}}\)
D.B.S
\(\frac{dy}{dt} = \frac{d}{dt}(a^{\cos^{-1} t})^{\frac{1}{2}}\)

\(\frac{dy}{dt} = \frac{1}{2} \frac{a^{\cos^{-1} t}}{\sqrt{a^{\cos^{-1} t}}} . log a . \frac{d\cos^{-1} t}{dt}\)
[/TEXT]

File 5: DifferentialSolutionWorse-page-5-preprocessed.png
[TEXT q=5]
\(\frac{dy}{dt}\) = - log a / 2.(\(a^{cos^{-1} t}\))^{3/2} ( -1 / \(\sqrt{1-x^2}\) )
\(\frac{dy}{dt}\) = - log a / 2 \(a^{cos^{-1} t}\) \(\sqrt{a^{cos^{-1} t}}\) ( -1 / \(\sqrt{1-x^2}\) )
Dividing 2 by 1
\(\frac{dy}{dt}\) / \(\frac{dx}{dt}\) = - log a / 2 \(a^{cos^{-1} t}\) \(\sqrt{a^{cos^{-1} t}}\) . ( -1 / \(\sqrt{1-x^2}\) )
/ log a / 2 \(a^{sin^{-1} t}\) \(\sqrt{a^{sin^{-1} t}}\) . ( -1 / \(\sqrt{1-x^2}\) )
\(\frac{dy}{dx}\) = - \(a^{sin^{-1} t-cos^{-1} t}\) \(\sqrt{a^{sin^{-1} t}}\) / \(\sqrt{a^{cos^{-1} t}}\)
\(\frac{dy}{dx}\) = - \(a^0\) \(\sqrt{a^{sin^{-1} t}}\) / \(\sqrt{a^{cos^{-1} t}}\)
\(\frac{dy}{dx}\) = - \(\frac{y}{x}\) (from given)
[/TEXT]

File 6: DifferentialSolutionWorse-page-6-preprocessed.png
\(6\ \text{Givn}\ (x-a)^2 + (y-b)^2 = c^2\)
\(\text{To show. }\frac{\left[1 + \left(\frac{dy}{dx}\right)^2\right]^{3/2}}{\frac{d^2y}{dx^2}}\text{ is constant \&}\)
\(\text{independent of}\)
\(\text{a \& b}\)
\(\text{n}\)
\((x-a)^2 + (y-b)^2 = c^2\)
\(x^2 + a^2 - 2ax + y^2 + b^2 - 2by = c^2\)
\(\text{D.B.s w.r.t x}\)

File 7: DifferentialSolutionWorse-page-7-preprocessed.png
[TEXT q=?]
Date: 1 / 1
[/TEXT]
[TEXT q=7]
7 Given \(e^{y}=y^{x}\)

To show \(\left(\frac{dy}{dx}\right)^{2}=\frac{(\log y)^{2}}{\log y-1}\)

n

\(e^{y}=y^{x}\)

taking log on both sides

\(\log e^{y}=\log y^{x}\)

\(\log e^{y}=x\log y\)

D.B.S w.r.t y

\(\frac{d\log e^{y}}{dy}=x\frac{d\log y}{dy}+\log y\cdot\frac{dx}{dy}\)

\(\frac{1}{e^{y}}\frac{de^{y}}{dy}=\frac{x}{y}+\log y\cdot\frac{dx}{dy}\)

\(\frac{1}{e^{y}}\cdot e^{y}=\frac{x}{y}+\log y\cdot\frac{dx}{dy}\)

\(1=\frac{x+y\log y\frac{dx}{dy}}{y}\)

\(y=x+y\log y\frac{dx}{dy}\)

\(y-x=y\log y\frac{dx}{dy}\)
[/TEXT]

File 8: DifferentialSolutionWorse-page-8-preprocessed.png
[TEXT q=7]
\frac{y-x}{y\log y} = \frac{dx}{dy}
[STRIKE]so[/STRIKE] Reciprocaling both sides
\frac{y\log y}{y-x}
[/TEXT]
