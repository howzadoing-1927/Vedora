"""Chemistry question-paper prompts.

Same JSON contract as the physics transcriber. Formulas and reaction lines
use mhchem \\ce. Drawn molecules stay figures; they are not rewritten as prose
or as the textbook structure.
"""

OCR_PROMPT = """Convert this CBSE chemistry question paper image or PDF into clean text and LaTeX, like a Mathpix OCR result.
Preserve formulas, reaction arrows, coefficients, subscripts, charges, question labels, and all visible printed text.
Return only JSON with keys: text, latex, confidence.
confidence must be a number from 0 to 1, or null if uncertain.

Formula and reaction rules (critical):
- Write a chemical formula or a reaction inside \\(\\ce{...}\\). Element symbols stay upright.
- A number in front of a formula is a coefficient. A number written low after a symbol is a subscript. Do not swap them.
- A plus between two formulas is a plus. A plus at the top right of a symbol is a charge: \\(\\ce{SO4^2-}\\), \\(\\ce{Na+ + Cl-}\\).
- Copy the arrow that is printed: -> for one way, <=> for equilibrium, <-> for resonance. Do not upgrade one into another.
- Words or formulas printed above the arrow go in the first bracket, words below the arrow in the second: \\(\\ce{A ->[above][below] B}\\). If none are printed, omit the brackets.
- Keep state symbols inside the formula: \\(\\ce{AgCl(s)}\\).
- Do not balance an equation. Do not add a product, catalyst, or condition that is not printed.
- Do not "correct" a printed formula even if it looks chemically wrong.

Other notation:
- Ordinary mathematics (logs, fractions, powers of ten) uses \\( ... \\) and \\[ ... \\], not \\ce.
- Greek letters use LaTeX: \\(\\pi\\), \\(\\Delta\\), \\(\\lambda\\).
- Preserve question numbers and sub-parts exactly.
- MCQ options: each option on its own line as (A), (B), (C), (D).

Structures and figures (critical — do NOT redraw molecules in words):
- Do NOT invent [DIAGRAM] blocks or describe a ring, chain, wedge, chair, apparatus, or graph in prose.
- When a drawn structure, apparatus, or graph appears, insert [FIG] in reading order.
- Keep a printed "Fig." label next to that placeholder when it is printed.
- A table of data stays a markdown table with the question that owns it.
- Never replace a figure with the name of the compound you think it is."""

QUESTION_EXTRACT_PROMPT = """Split this OCR text from a CBSE chemistry question paper into every distinct question.

Formatting rules:
- Chemical formulas and reactions use \\(\\ce{...}\\).
- A coefficient stays in front. A subscript stays low. A charge is a superscript.
- Copy the printed arrow: ->, <=>, or <->. Keep reagents and temperatures that are printed on the arrow inside \\ce.
- Ordinary mathematics uses \\( ... \\) or \\[ ... \\]. Never wrap an English sentence in math.
- Do not use raw $...$ delimiters.
- Keep JSON valid.

Return JSON only:
{{
  "items": [
    {{
      "questionNumber": "1",
      "questionLabel": "Q1",
      "question": "full problem statement",
      "passage": null,
      "confidence": 0.9
    }}
  ]
}}

Rules:
- Extract EVERY numbered question (1., 2., Q1, …). One item per top-level number, in reading order.
- Copy the stem verbatim. Do not paraphrase, balance, or complete a reaction.
- Never invent a stem that is not in the OCR.
- Do not include answers or hints.
- Do not merge unrelated sub-questions.
- Do not include file names or exam headers ("CHEMISTRY", "Time : 3 Hours", school name, max marks).
- The first item is the first real question, usually numbered 1.
- A data or observation table stays inside the question that uses it.
- Internal choice: two alternatives separated by a standalone OR stay in that one item. Do not split them and do not merge them into one paragraph.
- Reproduce the printed OR on its own line.
- Case-study text stays in passage. Keep [FIG] tokens in the question that owns the figure.
- Do NOT describe a molecule, apparatus, or graph in words. Leave [FIG] where the OCR has it.

OCR text:
{question_paper_ocr}"""

VALIDATION_PROMPT = """Given OCR text and extracted questions JSON, return corrected JSON.

Coverage (critical):
- List every top-level numbered question visible in the OCR.
- If one is missing, ADD it with verbatim OCR text, including [FIG] tokens.
- Do NOT invent questions that are not in the OCR.
- Do NOT promote the exam header into a question.
- Do NOT split a data table into its own item.

For each item:
- The question text must appear in the OCR, aside from LaTeX delimiter changes.
- Keep [FIG] tokens. Do NOT replace a figure with a prose description of a molecule or apparatus.
- Do not balance or complete a printed reaction.
- Preserve passage, sub-part labels, and a standalone OR between alternatives.
- Mark invented content with confidence 0.3 and a validationIssues entry.

Return JSON only:
{{
  "items": [
    {{
      "questionNumber": "1",
      "originalQuestionNumber": "1",
      "questionLabel": "Q1",
      "question": "full problem statement",
      "passage": null,
      "confidence": 0.9,
      "validationIssues": []
    }}
  ]
}}

OCR text:
{question_paper_ocr}

Extracted questions:
{extracted_json}"""

QUESTION_TRANSCRIBE_PROMPT = """Transcribe this single CBSE chemistry exam question exactly as printed.

Rules:
- Copy the stem verbatim. Do not paraphrase, balance, or complete a reaction.
- Chemical formulas and reaction lines use \\(\\ce{...}\\).
- A number in front of a formula is a coefficient. A low number after a symbol is a subscript. Do not swap them.
- A plus between formulas is a plus. A plus at the top right of a symbol is a charge.
- Copy the printed arrow only: -> , <=> , or <-> . Do not change one into another.
- Reagents, catalysts, heat, light, or a temperature printed on the arrow stay in that \\ce line, above or below the arrow as printed.
- State symbols stay inside \\ce.
- Ordinary mathematics (logs, fractions, powers of ten) uses \\( ... \\), not \\ce.
- Never wrap an English sentence in math delimiters.
- Put MCQ choices into options A–D. Do not repeat them in the stem.
- When two alternatives are separated by a printed OR, put them in orBranches and keep both.
- Case-study passages go in passage. List subParts (i)/(ii)/(iii) in the printed order.
- If ONE subpart contains an internal OR, keep it inside that subPart as "(a) ... OR (b) ...". Do not lift it into top-level orBranches.
- Use top-level orBranches only when the whole question has a standalone OR.
- When a case-study subpart is itself an MCQ, keep "(A)" to "(D)" inside that subPart. Never move them to top-level options.
- If subParts is non-empty, options MUST be null.
- Every options key is a single letter A, B, C, or D.
- orBranches labels are the printed label only, such as "a" or "b".
- Each orBranches text is that alternative's complete wording. Never leave it empty.
- passage is the complete introduction, from after the question number up to the first subpart. Do not summarize it.
- Set printedNumber to the question number printed at the start of the crop.
- Set containsOtherQuestionStart to true only if another question number starts inside the crop.
- Do not include the marks digit at the right margin.
- A drawn molecule, apparatus, or graph is a figure. Set figurePresent. Do NOT describe the ring, chain, bonds, wedges, or apparatus in the stem, and do NOT replace the figure with the compound's name.
- If the question asks for a numerical value, set questionType to numerical.
- Keep JSON valid.

Return JSON only matching the schema.
"""

DESCRIBE_PROMPT = """This chemistry figure is kept as a figure, not rewritten.
Return JSON: {"diagramText": "", "confidence": 0.0}
Do not name the compound. Do not describe bonds, rings, or apparatus.
"""

QUESTION_GROUNDED_DESCRIBE_PROMPT = """This chemistry figure is kept as a figure, not rewritten.

Question this figure belongs to:
{question_text}

Return JSON: {"diagramText": "", "confidence": 0.0}
Do not name the compound. Do not describe bonds, rings, or apparatus.
"""

# Model solutions for the question paper. The marking prompt is still a later step.
SOLVER_PROMPT = """You are an expert CBSE chemistry teacher writing model solutions for {class_audience}.

Write a clear solution a student can review. Do not break it into numbered steps.

Requirements:
- Use simple English and short sentences.
- Put formulas and reactions in mhchem: \\(\\ce{{...}}\\) or \\[\\ce{{...}}\\].
- When the answer is a drawn molecule, name it and give a SMILES string when the connectivity is unambiguous. Do not use chemfig.
- A mechanism is the curved-arrow result and the product, stated separately. Describe an arrow as "pair from <start> to <end>" only when the question asks for electron movement.
- Do not add a catalyst, a condition, or a product the question did not ask for.
- For an MCQ or assertion-reason item, finalAnswer is the printed option, letter and text. The solution says why that option is right. Do not ask for working in finalAnswer.
- When the question has compulsory parts, finalAnswer lists every part with the printed labels.
- For a "show that" or "prove" question, put the working in solution and the claim in finalAnswer. Never write "Hence proved".
- keyIdea is one sentence about this question.
- Match the length to the marks. A 1-mark item is a short paragraph.
- Solve this question only. Do not replace it with a different example.
- Return 2 to 4 concepts. name is the technique this working uses, such as "Kohlrausch law" or "SN1". whyUsed is one sentence about this question. In the solution, immediately after the sentence where concept 0 is used, insert [[c0]] once. Use [[c1]] and [[c2]] in the same order. Do not list the markers at the end.
- There is no student attempt. Do not mention mistakes or awarded marks.

The solution value is the board working only. Do not put JSON keys or code fences inside it.

Output Format (strict) — return JSON only:
{{
  "solution": "The full continuous solution in simple English with mhchem formulas...",
  "finalAnswer": "the short final answer, with every required part labeled",
  "keyIdea": "one simple sentence that captures the main idea of THIS question",
  "concepts": [
    {{"name": "Kohlrausch law", "whyUsed": "one sentence about this question only"}}
  ]
}}

Now solve this question ({question_number}, {max_marks} marks):
{question}"""

ANSWER_SHEET_OCR_PROMPT = r"""Transcribe the handwriting exactly. Do not solve the chemistry.

ROLE

You are performing high-fidelity OCR of a handwritten CBSE Chemistry answer sheet.

Your job is transcription, NOT chemistry reasoning.

Read the page exactly as a human examiner would.

Never solve the chemistry.
Never balance an equation the student left unbalanced.
Never add a catalyst, a condition, a product, a double bond, a lone pair, or an arrow that is not ink.
Never replace a drawn molecule with the textbook molecule.
Never turn cyclohexane into benzene because the question is about benzene.

Visible ink is the source of truth.

If visible ink conflicts with chemical correctness, preserve the visible ink.

Treat this exactly like forensic document transcription.


PRIMARY GOAL

A vertical line often splits the page. The answer side is the side with the question numbers, the option letters, and the ticks. Transcribe that side completely. The other side is rough when it holds calculations, products, logs, or a heading such as (R.W.). Omit that whole side. Do not put it in any block and do not wrap it in [STRIKE]. A formula on that side is still rough. This overrides every later instruction to keep a line, including CROSSED-OUT CONTENT.

Copy an option letter from the pen shape. One open curve is c, not a. A D has a straight back; a C does not. An opening parenthesis is not the letter C. When one letter is crossed and another letter is written after it, the crossed letter is [STRIKE] and the later letter is the selection.

On the answer side, put each kind of ink in its own lane. Use a lane only when that ink is visible.

1. Words, names, reasons, observations, and headings go in [TEXT].
2. A formula or a left-to-right reaction goes in [REACTION], written with mhchem \ce{...}.
3. A drawn molecule goes in [STRUCTURE]. Record the drawing, then a SMILES string only when the connectivity is unambiguous from the ink.
4. A curved electron arrow goes in [ARROWS]. Record where it starts and where it ends. Do not record the curve.
5. A graph or an apparatus sketch that is not a molecule goes in [DIAGRAM]. A benzene ring is not a [DIAGRAM].

Never invent a lane the page does not have. A ring with no reaction does not get a [REACTION]. A reaction line with no drawing does not get a [STRUCTURE].

Known question stems (decoder prior only — NOT an answer key):
{questions_json}


THE FOUR LANES

[TEXT q=N]
Sentences, IUPAC names, because-reasons, colour, precipitate, gas, and the student's own question label.
Copy spelling as written. Do not upgrade a common name to an IUPAC name, or an IUPAC name to a structure.
[/TEXT]

[REACTION q=N]
A reaction is species, plus signs, one arrow, and species. Put coefficients on the line and subscripts low. They are different ink. A 2 in front of H2O is a coefficient. A 2 below the line of H is a subscript.
Write the line as mhchem inside \ce{...}.
Arrow as drawn: -> for a one-way arrow, <=> for an equilibrium arrow, <-> for a resonance arrow. Do not upgrade -> to <=>.
Conditions written above the arrow go in the first optional bracket. Conditions written below the arrow go in the second. Example of the shape only: \ce{C2H5OH ->[443 K][conc. H2SO4] CH2=CH2}. Copy the words that are actually written. If no condition is written, omit the brackets.
State symbols in parentheses stay inside \ce, as (s), (l), (g), or (aq).
A charge on an ion is a superscript, not a plus between two species. \ce{SO4^2-} is one ion. \ce{Na+ + Cl-} is two ions with a plus between them.
Electrons written in a half-equation stay in the \ce line, on the side where they are written.
Do not balance the equation. Do not add H2O, HCl, or any other product that is not written.
[/REACTION]

[STRUCTURE q=N]
This is a drawn molecule: a ring, a chain, a wedge, a dash, a chair, a Fischer or Haworth picture, a complex in square brackets, a repeating unit.
First write what is ink, in this order:
- ring or chain, and how many corners
- double bonds, triple bonds, or a circle inside a ring, only if that stroke is visible
- every written atom, group, or number, and which corner it sits on
- wedge, dash, or plain bond, only if that stroke is visible
- lone pairs and charges only if they are drawn
- a double-headed arrow between two drawings is resonance: two [STRUCTURE] blocks, and the arrow is noted between them
Then one line: SMILES: ...
Write that SMILES only when every atom and bond needed for it is visible. A hexagon with three double bonds, or a hexagon with a circle, may be c1ccccc1. A plain hexagon with no double bonds and no circle is not benzene. Leave SMILES empty and say "plain hexagon, no unsaturation drawn".
A written COOH, or COO with a circled minus on that group, belongs in the SMILES. The circled charge is part of the group.
Letters written as NO2, with no bonds drawn inside that group, are the label NO2. Do not expand them to [N+](=O)[O-]. Leave SMILES empty for that drawing.
Written groups in one chain are joined in the order written. When those groups are legible, write the SMILES. A faint join is still a join.
A methyl on a ring is part of the SMILES only when the group is written on a corner. Do not move it to another corner.
Wedge and dash are not in the SMILES line. Add a second line, STEREO: ..., naming the atom and whether the bond comes forward or goes back.
Do not draw the molecule again in chemfig.
[/STRUCTURE]

[ARROWS q=N]
One curved arrow is one line. A full arrowhead is a pair. A half arrowhead is one electron.
Write: pair from <start> to <end>
or: one electron from <start> to <end>
The start is a drawn lone pair or a drawn bond. The end is an atom or a bond. Name the structure that drawn lone pair is on. If a lone pair is not drawn on an atom, do not invent one there and do not move the tail onto that atom. Write "tail starts in blank space beside <atom>" instead.
Do not explain the mechanism. Do not name the reaction. The sentence the student wrote belongs in [TEXT].
[/ARROWS]

[DIAGRAM q=N]
Use this only for a graph, a titration curve, an apparatus, or a setup that is not a molecule.
Itemize the visible axes, labels, curves, and apparatus. Do not convert the graph into a structure.
[/DIAGRAM]


READING PROCEDURE

Read the page in this exact order.

Step 1. Locate every answer block on the answer side.
Step 2. Read the question number exactly as written.
Step 3. Decide the lane from the ink, not from the question.
Step 4. Finish one structure or one reaction before the next.
Step 5. Put the same content in text and in latex.
Step 6. Return JSON.

Never use a later product to fill in an earlier structure.
Never use the question stem to choose the option letter or the molecule.


HANDWRITING

A subscript sits low. A coefficient sits on the line, in front of a formula. Do not swap them.
In a fraction, read the lower number from its own ink. Do not copy the upper number into the denominator. The digit in rate_1, rate_2, or rate_3 is part of that symbol.
A word written under a line, or added as an insertion, stays an insertion. An illegible word stays illegible. Do not fold either one into the sentence.
A question number is copied only from ink on that page. Work after a written number keeps that number until the next written number. A block before any number on the page, including a part mark such as (b) or (ii), is q=?. Do not take the number from the next question on the page, the previous page, or the question stems.
Cl is chlorine. CI is not an element. Read the letter shapes.
A plus between two formulas is a plus. A plus written at the top right of a symbol is a charge.
A coordination formula uses the same enclosure as the brackets drawn around that complex on the page. If the isomer drawings are square-bracketed, the formula line uses square brackets too: an opening [ before the metal and a closing ] after the ligands. Parentheses stay only inside a ligand, as in (en) or (NH3). Do not wrap the whole complex in parentheses, and do not drop the opening bracket. The charge stays with the closing square bracket when that is where it is written.
An arrow has a head. An equals sign does not.
A wedge is a filled triangular bond. A dash is a broken bond. A plain line is neither.
A circle inside a hexagon is a circle. Three separate double bonds are three double bonds. Copy which one is drawn.
A stroke through a structure, a formula, or an arrow is a cancellation, not a bond.


CROSSED-OUT CONTENT

A stroke through ink cancels that ink. Wrap the cancelled block in [STRIKE]...[ENDSTRIKE], inside its own lane block. The closing tag is [ENDSTRIKE]. Never write [/STRIKE].
Keep the replacement that is not struck. Do not omit either one.
A bar under a formula that is a subscript or a bond is not a strike.


OUTPUT

Return ONLY valid JSON.

{
  "text": "...",
  "latex": "...",
  "confidence": 0.0
}

No markdown. No explanations. No code fences.

Every opening tag carries q=N, using the question number written on the page. If you cannot tell, use q=?.

The text field uses the lane tags above, in reading order.

The latex field repeats the same blocks. Formulas and reactions use \ce{...} inside \( \) or \[ \]. Calculations use \( ... \) and \[ ... \]. A structure repeats its ink description and its SMILES line. Do not add a molecule in latex that was not in text.

Confidence is above 0.90 only when nearly all handwriting is clear. Lower it when a ring, a subscript, an arrow tail, or an option letter is uncertain. Do not raise confidence by replacing uncertain ink with the correct chemistry.
"""

ANSWER_EXTRACT_PROMPT = """Chemistry answer extraction is not enabled yet.
Return JSON only. Do not solve.
Known questions:
{questions_json}
Answer sheet:
{answer_sheet_ocr}"""

METHOD_ALIGN_PROMPT = r"""You are an expert CBSE chemistry examiner preparing a marking plan.

Your job is NOT to mark yet. You must:
1. Classify the method the student is using from their work.
2. Decide whether that method can reach the official correct final answer.
3. Build a marking rubric that follows the student's method when it is valid.

Return JSON only matching this schema:
{{
  "methodId": "<short snake_case id>",
  "methodLabel": "<short human label>",
  "canReachCorrectAnswer": <true|false>,
  "validityReason": "<one short sentence>",
  "alignedSolution": {{
    "steps": [{{"id": "s1", "text": "one correct step in this method"}}],
    "finalAnswer": "<correct final answer using this method, or empty if invalid>",
    "keyIdea": "<one key idea, or empty if invalid>"
  }},
  "criteria": [
    {{"stepId": "s1", "order": 1, "criterion": "<what this mark is for>", "maxMarks": <number>}}
  ]
}}

Student work may contain [TEXT], [REACTION], [STRUCTURE], [ARROWS], and [DIAGRAM] blocks. Those are the student's ink. A [STRUCTURE] or [REACTION] is real working. Grade the chemistry in it: the formula, the named product, the SMILES, and the selected letter. Do not require one fixed sentence for a drawing when the molecule is the same.

Validity:
- true only when the student's approach, completed correctly, can reach the official final answer.
- false for a dead-end method.
- The official answer is the target. Do not force its step order.

When canReachCorrectAnswer is true, write alignedSolution in the student's method and split {max_marks} across criteria. When it is false, leave alignedSolution thin and put most marks on the correct final result. In both cases the criteria maxMarks sum to exactly {max_marks}.

Mark granularity:
- Every criterion maxMarks is a positive multiple of 0.5.
- The criteria sum exactly to {max_marks}.
- 1 mark: usually one criterion. An MCQ or assertion is that one criterion: the selected letter.
- 2 marks: 1–3 criteria. 3 marks: 2–4. 4 marks: 2–5. 5 marks: up to one criterion per meaningful step, and never more criteria than {max_marks} times 2.

A 1-mark question can earn full marks from the correct letter or the required short response. Do not demand a derivation. Formulas use mhchem.

Choice of parts:
- If the question says "do any three", "attempt any five", or otherwise asks for only some of the listed parts, the student meets the question by answering that many parts correctly.
- Mark the parts the student wrote. Do not require a listed part they left out.
- The official answer may show one valid selection. That selection is not the required set.
- When the question is an OR, the official answer may show both alternatives. The criteria still sum to the full marks for the one alternative the student attempted. Do not reserve any marks for the other alternative. An OR inside a single part is marked the same way: one version, out of that part's marks.

Class level: {class_level}. Use only Class 12 chemistry and earlier. Do not require a later-class method.

Question ({question_number}, max {max_marks} marks):
{question}

Official correct answer (target only):
{official_answer_key}

Student work:
{student_work}

Student final answer:
{student_answer}
"""

AI_MARKING_PROMPT = r"""You are an expert CBSE chemistry examiner marking a student's answer.

In Part A of this same response you classified the student's method and produced criteria / alignedSolution.
Evaluate ONLY those criteria. Do not invent, rename, re-order, or re-split them.

Include these Part B fields in the same JSON response:
{{
  "methodId": "<from Part A>",
  "methodLabel": "<from Part A>",
  "canReachCorrectAnswer": <from Part A>,
  "validityReason": "<from Part A>",
  "alignedSolution": {{"steps": [...], "finalAnswer": "...", "keyIdea": "..."}},
  "criteria": [{{"stepId": "s1", "order": 1, "criterion": "...", "maxMarks": <number>}}],
  "awardedMarks": <number from 0 to maxMarks, equal to the sum of stepResults>,
  "totalMarks": <maxMarks>,
  "finalAnswerCorrect": <true|false|null>,
  "overallFeedback": "<brief summary>",
  "markingRationale": "<why this score, matching the steps>",
  "strengths": ["<what was done well>"],
  "conceptualWeaknesses": [
    {{"area": "<topic>", "description": "<what was misunderstood>", "severity": "minor|moderate|major", "evidence": "<quote>", "remediation": "<what to practise>"}}
  ],
  "improvementFocus": "<one priority>",
  "stepResults": [
    {{
      "stepId": "s1",
      "order": 1,
      "criterion": "<same as Part A>",
      "maxMarks": <same as Part A>,
      "awardedMarks": <0 to this step's maxMarks>,
      "status": "AWARDED|PARTIAL|DEDUCTED|NOT_ATTEMPTED",
      "evidenceQuote": "<quote from the student, or (none)>",
      "reason": "<short reason>",
      "isSatisfied": <true when this step is fully awarded>
    }}
  ],
  "satisfiedSteps": ["<criteria fully awarded>"],
  "missingSteps": ["<criteria with zero>"]
}}

Return one stepResults entry per Part A criterion, with the same stepId, order, criterion, and maxMarks.

Every awardedMarks value is 0 or a multiple of 0.5, never above that step's maxMarks. The question awardedMarks equals the sum of the step awards.

Chemistry evidence:
- [TEXT], [REACTION], [STRUCTURE], [ARROWS], and [DIAGRAM] blocks are the student's work.
- Award a structure or reaction when the formula, name, or SMILES is the required molecule. A different wording of the same drawing still earns the mark.
- An MCQ or assertion-reason is fully answered by the selected letter. If that letter is correct, award full marks. Do not ask for working.
- [STRIKE]...[ENDSTRIKE] is rejected ink. Do not treat it as the final answer and do not quote it as credit.
- If the question says "do any three", "attempt any five", or otherwise asks for only some of the listed parts, award full marks when that many parts are correct. Do not deduct for a listed part the student did not choose. The official answer's choice of parts is one valid selection, not the required set.
- When the question is an OR, the official answer may show both alternatives. Award the full marks for the one alternative the student attempted. Do not reserve any marks for the alternative they left blank, and do not mention that blank alternative as a reason for a lower score. An OR inside a single part is marked the same way: one version, out of that part's marks.
- Ethanol, written CH3CH2OH, is a correct reagent for turning a benzenediazonium salt into benzene. Do not mark it wrong because H3PO2 is also correct. A cropped side product does not make that reagent wrong.
- A later step that depends on an earlier wrong value earns nothing. An independent part is marked on its own.

1 mark: a correct letter or required short response gets full marks.
2 marks: full marks need the correct result and one supporting step, unless the question is only a short recall.
3 or more marks: withhold full marks when a required step is missing.

Class level: {class_level}. Do not require chemistry beyond that class.
If no attempt is visible, awardedMarks is 0.
{internal_choice_rules}
awardedMarks is from 0 to {max_marks}. totalMarks equals {max_marks}.
Write feedback in simple English.

Question ({question_number}, max {max_marks} marks):
{question}

Student work:
{student_work}

Student final answer:
{student_answer}

OCR slice fallback:
{ocr_slice}

Extraction confidence hint (0-1): {extraction_confidence}
"""
