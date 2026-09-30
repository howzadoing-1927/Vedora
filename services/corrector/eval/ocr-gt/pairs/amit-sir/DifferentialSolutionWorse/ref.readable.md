File 1: DifferentialSolutionWorse-page-1-preprocessed.png
[TEXT q=?]
2/6
Name- Tanishka sharma
Class - 12th
Test
[/TEXT]
[TEXT q=1]
1.
Given, x = a\cos^{3}t        y = a\sin^{3}t
D.B.S                    O.B.S
\(\frac{dx}{dt} = a.3\cos^{2}t . dcos t /dt\)        \(\frac{dy}{dt} = a\ 3\sin^{2}t d\sin t /dt\)
\(\frac{dx}{dt} = 3a\cos^{2}t . \sin t\) (1)      \(\frac{dy}{dt} = 3a\sin^{2}t (-\cos t)\)
                                   \(\frac{dy}{dt} = -3a\sin^{2}t\cos t\)
                                   (2)
dividing 2 by 1
\[
\begin{aligned}
\frac{\dfrac{dy}{[STRIKE]dt[ENDSTRIKE]}}
     {\dfrac{dx}{[STRIKE]dt[ENDSTRIKE]}}
&=
\frac{
-[STRIKE]3a[ENDSTRIKE]\sin^{[STRIKE]2[ENDSTRIKE]}t
[STRIKE]\cos t[ENDSTRIKE]
}{
[STRIKE]3a[ENDSTRIKE]\cos^{[STRIKE]2[ENDSTRIKE]}t
[STRIKE]\sin t[ENDSTRIKE]
} \\[6pt]
\frac{dy}{dx}
&= -\frac{\sin t}{\cos t}
= -\tan t
\end{aligned}
\]
At \(t = \frac{3\pi}{4}\)
\(-\tan t = -\tan \frac{3\pi}{4} = -(-1) = 1\)
SELECTED: D
[/TEXT]
[TEXT q=2]
2 Given
\(y = \frac{1}{1 + x^{a-b} + x^{c-b}} + \frac{1}{1 + x^{b-c} + x^{a-c}} + \frac{1}{1 + x^{b-a} + x^{c-a}}\)
To Find \(\frac{dy}{dx}\)
[/TEXT]

File 2: DifferentialSolutionWorse-page-2-preprocessed.png
[TEXT q=2]
y = \(\frac{1}{1+\frac{x^a}{x^b}+\frac{x^c}{x^b}}+\frac{1}{1+\frac{x^b}{x^c}+\frac{x^a}{x^c}}+\frac{1}{1+\frac{x^b}{x^a}+\frac{x^c}{x^a}}\)
y = \(\frac{x^b}{x^a+x^b+x^c}+\frac{x^c}{x^a+x^b+x^c}+\frac{x^a}{x^a+x^b+x^c}\)
y = \(\frac{[STRIKE]x^a+x^b+x^c[ENDSTRIKE]}{[STRIKE]x^a+x^b+x^c[ENDSTRIKE]}\)
y = 1
D.B.S
\(\frac{dy}{dx}=0\)
SELECTED: b
[/TEXT]
[TEXT q=3]
3 Given \(x\sqrt{1+y} + y\sqrt{1+x} = 0\)
To show \(\frac{dy}{dx} = - \frac{1}{(x+1)^2}\)
[STRIKE]u + v = 0 write \(u = x\sqrt{1+y}, v = y\sqrt{1+x}\)[ENDSTRIKE]
D.B.S
\[
\frac{d}{dx}\left(x\sqrt{1+y}\right)
+
\frac{d}{dx}\left(y\sqrt{1+x}\right)
=0
\]

\[
x\frac{d\sqrt{1+y}}{dx}
+\sqrt{1+y}\frac{dx}{dx}
+y\frac{d\sqrt{1+x}}{dx}
+\sqrt{1+x}\frac{dy}{dx}
\]
[/TEXT]

File 3: DifferentialSolutionWorse-page-3-preprocessed.png
\[\frac{x}{2\sqrt{1+y}}\frac{dy}{dx}+\sqrt{1+y}+\frac{y}{2\sqrt{1+x}}+\sqrt{1+x}\frac{dy}{dx}=0\]
\[\frac{dy}{dx}\left[\frac{x}{2\sqrt{1+y}}+\sqrt{1+x}\right]=-\sqrt{1+y}-\frac{y}{2\sqrt{1+x}}\]
\[\frac{dy}{dx}\left[\frac{x+2\sqrt{1+x}\sqrt{1+y}}{2\sqrt{1+y}}\right]=\frac{-2\sqrt{1+y}\sqrt{1+x}-y}{2\sqrt{1+x}}\]
\[\frac{dy}{dx}=\frac{-(2\sqrt{1+y}\sqrt{1+x}+y)\cdot [STRIKE]2[ENDSTRIKE]\sqrt{1+y}}{(x+2\sqrt{1+x}\sqrt{1+y})\cdot [STRIKE]2[ENDSTRIKE]\sqrt{1+y}}\]
\[\text{Q4 given } y = x\log\left(\frac{x}{a+bx}\right)\]
\[\text{To prove } x^3 \frac{d^2y}{dx^2} = (x\,dy/dx - y)^2\]
\[\text{Sol}\]
\[y = x\log\left(\frac{x}{a+bx}\right)\]
\[\text{y = x [ log \{x - log(a-bx)]}\]
\[\text{• D.B.S w.r.t x}\]
\[
\begin{aligned}
\frac{dy}{dx}
&= x\cdot\frac{d}{dx}\left[\log x-\log(a-bx)\right] \\
&\quad+\left(\log x-\log(a-bx)\right)
\frac{[STRIKE]dx[ENDSTRIKE]}{[STRIKE]dx[ENDSTRIKE]} \\[6pt]
\frac{dy}{dx}
&= [STRIKE]x[ENDSTRIKE]\cdot\frac{1}{[STRIKE]x[ENDSTRIKE]}
-x\cdot\frac{1}{a-bx}\cdot(-b) \\
&\quad+\left(\log x-\log(a-bx)\right)
\end{aligned}
\]

File 4: DifferentialSolutionWorse-page-4-preprocessed.png
[TEXT q=5]
. Given
x = \(\sqrt{a^{\sin^{-1} t}}\)        y = \(\sqrt{a^{\cos^{-1} t}}\)
To show: \(\frac{dy}{dx} = -\frac{y}{x}\)
→ D.B.S
\(\frac{dx}{dt} = \frac{d}{dt}(a^{\sin^{-1} t})^{\frac{1}{2}}\)
\(\frac{dx}{dt} = \frac{1}{2}(a^{\sin^{-1} t})^{-\frac{1}{2}} \cdot \frac{d a^{\sin^{-1} t}}{dt}\)
\(\frac{dx}{dt} = \frac{1}{2\sqrt{a^{\sin^{-1} t}}} \cdot a^{\sin^{-1} t} \cdot \log a \cdot \frac{d \sin^{-1} t}{dt}\)
\(\frac{dx}{dt} = \frac{\log a}{2\sqrt{a^{\sin^{-1} t}}\cdot(a^{\sin^{-1} t})^{-1}} \quad \frac{1}{\sqrt{1-x^2}}\)
\(\frac{dx}{dt} = \frac{\log a}{2\cdot(a^{\sin^{-1} t})^{3/2}} \quad \frac{1}{\sqrt{1-x^2}}\)
Now, \(y = \sqrt{a^{\cos^{-1} t}}\)
→ D.B.S
\(\frac{dy}{dt} = \frac{d}{dt}(a^{\cos^{-1} t})^{\frac{1}{2}}\)
\(\frac{dy}{dt} = \frac{1}{2}\frac{a^{\cos^{-1} t}}{\sqrt{a^{\cos^{-1} t}}} \cdot \log a \cdot \frac{d\cos^{-1} t}{dt}\)
[/TEXT]

File 5: DifferentialSolutionWorse-page-5-preprocessed.png
[TEXT q=5]
\frac{dy}{dt} = \frac{\log a}{2.(a^{\cos^{-1}t})^{3/2}}\left(\frac{-1}{\sqrt{1-x^2}}\right)
\frac{dy}{dt} = \frac{\log a}{2a^{\cos^{-1}t}\sqrt{a^{\cos^{-1}t}}}\left(\frac{-1}{\sqrt{1-x^2}}\right)
Dividing 2 by (1)
\[
\frac{
\dfrac{dy}{[STRIKE]dt[ENDSTRIKE]}
}{
\dfrac{dx}{[STRIKE]dt[ENDSTRIKE]}
}
=
\frac{
\dfrac{[STRIKE]\log a[ENDSTRIKE]}
{[STRIKE]2[ENDSTRIKE]a^{\cos^{-1}t}\sqrt{a^{\cos^{-1}t}}}
}{
\dfrac{[STRIKE]\log a[ENDSTRIKE]}
{[STRIKE]2[ENDSTRIKE]a^{\sin^{-1}t}\sqrt{a^{\sin^{-1}t}}}
}
\cdot
\frac{
[STRIKE]\left(\dfrac{1}{\sqrt{1-x^2}}\right)[ENDSTRIKE]
}{
-[STRIKE]\left(\dfrac{1}{\sqrt{1-x^2}}\right)[ENDSTRIKE]
}
\]
\frac{dy}{dx} = -\frac{a^{\sin^{-1}t}\sqrt{a^{\sin^{-1}t}}}{a^{\cos^{-1}t}\sqrt{a^{\cos^{-1}t}}}
\frac{dy}{dx} = -\frac{a^{\sin^{-1}t-\cos^{-1}t}\sqrt{a^{\sin^{-1}t}}}{\sqrt{a^{\cos^{-1}t}}}
\frac{dy}{dx} = -\frac{a^{0}\sqrt{a^{\sin^{-1}t}}}{\sqrt{a^{\cos^{-1}t}}}
\frac{dy}{dx} = -\frac{y}{x} \,(from Given)
[/TEXT]
File 6: DifferentialSolutionWorse-page-6-preprocessed.png
[TEXT q=6]
6 Given \((x-a)^2 + (y-b)^2 = c^2\)
To prove. \(\frac{[1 + (\frac{dy}{dx})^2]^{3/2}}{\frac{d^2y}{dx^2}}\) is constant Z
independent of
a & b

n
\((x-a)^2 + (y-b)^2 = c^2\)
\(x^2 + a^2 - 2ax + y^2 + b^2 - 2by = c^2\)
[STRIKE]D.B.S with x[ENDSTRIKE]
[/TEXT]

File 7: DifferentialSolutionWorse-page-7-preprocessed.png
[TEXT q=?]
Date: / /
[/TEXT]
[TEXT q=7]
∴ Given \(e^y = y^x\)
To show \(\left(\frac{dy}{dx}\right)^2 = \frac{(\log y)^2}{\log y - 1}\)

\(e^y = y^x\)
taking log on both sides
\(\log e^y = \log y^x\)
\(\log e^y = x \log y.\)
D.B.S w.r.t y
\(\frac{d\log e^y}{dy} = x\frac{d\log y}{dy} + \log y . \frac{dx}{dy}\)
\[
\begin{aligned}
\frac{1}{[STRIKE]e^y[ENDSTRIKE]}
\cdot [STRIKE]e^y[ENDSTRIKE]
&= \frac{x}{y}+\log y\cdot\frac{dx}{dy} \\[6pt]
1 &= \frac{x+y\log y\frac{dx}{dy}}{y} \\[6pt]
y &= x+y\log y\frac{dx}{dy} \\[6pt]
y-x &= y\log y\frac{dx}{dy}
\end{aligned}
\]
[/TEXT]

File 8: DifferentialSolutionWorse-page-8-preprocessed.png
[TEXT q=7]
\frac{y-x}{y\log y} = \frac{dx}{dy}
 Reciprocating both sides
\frac{y\log y}{y-x}
[/TEXT]
