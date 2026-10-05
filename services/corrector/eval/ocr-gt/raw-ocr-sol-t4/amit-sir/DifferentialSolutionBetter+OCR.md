# DifferentialSolutionBetter+OCR

Source: `DifferentialSolutionBetter.pdf`  
Paper: amit-sir  
Pages: 8

---

File 1: DifferentialSolutionBetter-page-1-preprocessed.png
[TEXT q=1]
Solution
Q1. \(x = a\cos^3 t\quad y = a\sin^3 t\)
\[\frac{dx}{dt} = 3a\cos^2 t\sin t\qquad \frac{dy}{dt} = 3a\sin^2 t\cos t\]
\[\frac{dy}{dx} = \frac{[STRIKE]3a[ENDSTRIKE]\sin^{[STRIKE]2[ENDSTRIKE]} t\,[STRIKE]\cos t[ENDSTRIKE]}{[STRIKE]3a[ENDSTRIKE]\cos^{[STRIKE]2[ENDSTRIKE]} t\,[STRIKE]\sin t[ENDSTRIKE]} = \tan t\]
at \(t = \frac{3\pi}{4}\)
\[\frac{dy}{dx} = \tan\frac{3\pi}{4} = \tan\left(\pi - \frac{\pi}{4}\right) = -\tan\frac{\pi}{4}\]
\[= -1\]
Option (a) is correct
[/TEXT]
[TEXT q=2]
Q2. \(y = \frac{1}{1 + x^{a-b} + x^{c-b}} + \frac{1}{1 + x^{b-c} + x^{a-c}}\)
\[+ \frac{1}{1 + x^{b-a} + x^{c-a}}\]
\[y = \frac{1}{1 + \frac{x^a}{x^b} + \frac{x^c}{x^b}} + \frac{1}{1 + \frac{x^b}{x^c} + \frac{x^a}{x^c}} + \frac{1}{1 + \frac{x^b}{x^a} + \frac{x^c}{x^a}}\]
\[y = \frac{x^b}{x^b + x^a + x^c} + \frac{x^c}{x^c + x^b + x^a} + \frac{x^a}{x^a + x^b + x^c}\]
[/TEXT]

File 2: DifferentialSolutionBetter-page-2-preprocessed.png
[TEXT q=2]
\(y = \frac{x^a + x^b + x^c}{x^a + x^b + x^c}\)
\(y = 1\)
\(\frac{dy}{dx} = 0\)    option (b) is correct
[/TEXT]
[TEXT q=3]
Q3. \(x\sqrt{1+y} + y\sqrt{1+x} = 0\)
\(x\sqrt{1+y} = -y\sqrt{1+x}\)
S.B.S
\(x^2(1+y) = y^2(1+x)\)
\(x^2 + x^2y = y^2 + y^2x\)
\((x^2-y^2) + (x^2y-y^2x) = 0\)
\((x+y)(x-y) + xy(x-y) = 0\)
\((x-y)(x+y+xy) = 0\)
Either \(x-y = 0\)    OR \(x+y+xy = 0\)
\(x = y\)    \(x+y(1+x) = 0\)
Rejected (∵ given    \(y(1+x) = -x\)
\(x \ne y\))    \(y = \frac{-x}{1+x}\)
[/TEXT]

File 3: DifferentialSolutionBetter-page-3-preprocessed.png
[TEXT q=3]
\[y = -\frac{x}{1+x}\]
D. B S
\[\frac{dy}{dx} = -\left[\frac{(1+x)-x}{(1+x)^2}\right]\]
\(\frac{dy}{dx} = -\frac{1}{(1+x)^2}\)  proved.
[/TEXT]
[TEXT q=4]
Q4. \(y = x\log\left(\frac{x}{a+bx}\right)\)
\[\frac{y}{x} = \log\left(\frac{x}{a+bx}\right)\]
\[\frac{y}{x} = \log x - \log(a+bx)\]
D. B S
\[\frac{x\frac{dy}{dx}-y}{x^2} = \frac{1}{x} - \frac{b}{a+bx}\]
\[\frac{x\frac{dy}{dx}-y}{x^2} = \frac{a+[STRIKE]b[ENDSTRIKE]x-[STRIKE]b[ENDSTRIKE]x}{x(a+bx)}\]
[/TEXT]

File 4: DifferentialSolutionBetter-page-4-preprocessed.png
[TEXT q=4]
Mult. both sides by \(x^{2}\)
\[x^{3}\frac{d^{2}y}{dx^{2}} = \frac{a^{2}x^{2}}{(a+bx)^{2}}\]
,, \[= \left(\frac{ax}{a+bx}\right)^{2}\]
,, \[= \left(x\frac{dy}{dx}-y\right)^{2}\] (using eq ①)
[/TEXT]

File 5: DifferentialSolutionBetter-page-5-preprocessed.png
[TEXT q=5]
Q5  \(x = \sqrt{a^{\sin^{-1}t}}\)    \(y = \sqrt{a^{\cos^{-1}t}}\)
S B S
\[x^2 = a^{\sin^{-1}t} \;—\; ①\]
\[2x\frac{dx}{dt} = a^{\sin^{-1}t}\log a \cdot \frac{1}{\sqrt{1-t^2}}\]
\[2[STRIKE]x[ENDSTRIKE]\frac{dx}{dt} = \frac{x^{[STRIKE]2[ENDSTRIKE]}\log a}{\sqrt{1-t^2}}\] (using eq. ①)
\[\boxed{\frac{dx}{dt} = \frac{x\log a}{2\sqrt{1-t^2}}}\]
Now  \(y = \sqrt{a^{\cos^{-1}t}}\)
S. B. S
\[y^2 = a^{\cos^{-1}t} \;—\; ②\]
\[2y\frac{dy}{dt} = a^{\cos^{-1}t}\log a\left(\frac{-1}{\sqrt{1-t^2}}\right)\]
\[2[STRIKE]y[ENDSTRIKE]\frac{dy}{dt} = \frac{-y^{[STRIKE]2[ENDSTRIKE]}\log a}{\sqrt{1-t^2}}\] (using eq. ②)
\[\boxed{\frac{dy}{dt} = \frac{-y\log a}{2\sqrt{1-t^2}}}\]
[/TEXT]

File 6: DifferentialSolutionBetter-page-6-preprocessed.png
[TEXT q=5]
\[\frac{dy}{dx}=\frac{\frac{-y[STRIKE]\log a[ENDSTRIKE]}{[STRIKE]2\sqrt{1-t^2}[ENDSTRIKE]}}{\frac{x[STRIKE]\log a[ENDSTRIKE]}{[STRIKE]2\sqrt{1-t^2}[ENDSTRIKE]}}\]
\(\frac{dy}{dx}=-\frac{y}{x}\).
[/TEXT]
[TEXT q=6]
Q6 \((x-a)^2+(y-b)^2=c^2\) — ①
D.B.S
\[2(x-a)+2(y-b)\frac{dy}{dx}-0\]
\[(x-a)+(y-b)\frac{dy}{dx}-0\]
\[(y-b)\frac{dy}{dx}=-(x-a)\]
\(\frac{dy}{dx}=-\frac{(x-a)}{y-b}\) — ②
Again D.B.S
\[\frac{d^2y}{dx^2}=-\Big[\frac{(y-b)-(x-a)\frac{dy}{dx}}{(y-b)^2}\]
[/TEXT]

File 7: DifferentialSolutionBetter-page-7-preprocessed.png
[TEXT q=6]
\[\frac{d^{2}y}{dx^{2}}=-\frac{\left[(y-b)+\frac{(x-a)^{2}}{(y-b)}\right]}{(y-b)^{2}}\] (using eq. ②
\[\frac{d^{2}y}{dx^{2}}=-\left[\frac{(y-b)^{2}+(x-a)^{2}}{(y-b)^{3}}\right]\]
\[\frac{d^{2}y}{dx^{2}}=-\frac{c^{2}}{(y-b)^{3}}\] ③ (using eq ①)
Now
\[\frac{\left[1+\left(\frac{dy}{dx}\right)^{2}\right]^{\frac{3}{2}}}{\frac{d^{2}y}{dx^{2}}}=\frac{\left[1+\frac{(x-a)^{2}}{(y-b)^{2}}\right]^{\frac{3}{2}}}{-\frac{c^{2}}{(y-b)^{3}}}\] (using ② & ③)
\[=\frac{\left[\frac{(y-b)^{2}+(x-a)^{2}}{(y-b)^{2}}\right]^{\frac{3}{2}}}{-\frac{c^{2}}{(y-b)^{3}}}\]
\[=\frac{\left[\frac{c^{[STRIKE]2[ENDSTRIKE]}}{[STRIKE](y-b)^{2}[ENDSTRIKE]}\right]^{\frac{3}{[STRIKE]2[ENDSTRIKE]}}}{-\frac{c^{2}}{(y-b)^{[STRIKE]3[ENDSTRIKE]}}}=\frac{\frac{c^{3}}{(y-b)^{3}}}{-\frac{c^{2}}{(y-b)^{3}}}=-c\]
[/TEXT]

File 8: DifferentialSolutionBetter-page-8-preprocessed.png
[TEXT q=7]
⑦ \(e^y = y^x\)
Taking log
\[\log e^y = \log y^x\]
\[y\log e = x\log y\]
\[y = x\log y \quad (\because \log e = 1)\]
\[x = \frac{y}{\log y}\]
\[\frac{dx}{dy} = \frac{\log y - [STRIKE]y[ENDSTRIKE]\cdot\frac{1}{[STRIKE]y[ENDSTRIKE]}}{(\log y)^2}\]
\[\frac{dx}{dy} = \frac{\log y - 1}{(\log y)^2}\]
\[\frac{dy}{dx} = \frac{(\log y)^2}{\log y - 1}\]
[/TEXT]
