/* Original practice examples for the landing page; no board-score predictions. */
window.VedoraBoardPractice = {
  '10': [
    {
      topic: 'Quadratic equations', short: 'Quadratics',
      question: 'x² − 5x + 6 = 0. Which answer includes every solution?',
      choices: ['x = 2 only', 'x = 3 only', 'x = 2 or x = 3'], correct: 2,
      explanation: '(x − 2)(x − 3) = 0. Either factor can be zero, so include both roots: 2 and 3.',
      tip: 'Set each factor equal to zero. Check that you have included both roots.',
      practice: [
        {question: 'Solve x² − 7x + 12 = 0 by factorisation. Show each step.', hint: 'Find two numbers whose product is 12 and sum is −7.', answer: 'x = 3 or x = 4.', steps: ['The numbers −3 and −4 have product 12 and sum −7. Split −7x into −3x − 4x.', 'x² − 3x − 4x + 12 = 0. Group the terms: x(x − 3) − 4(x − 3) = 0.', 'Take out the common bracket: (x − 3)(x − 4) = 0.', 'A product is zero when at least one factor is zero. So x − 3 = 0 or x − 4 = 0.', 'The roots are 3 and 4. Check: 9 − 21 + 12 = 0 and 16 − 28 + 12 = 0.']},
        {question: 'Solve x² − 9x + 20 = 0 by factorisation.', hint: 'Find two numbers whose product is 20 and sum is −9.', answer: 'x = 4 or x = 5.', steps: ['Use −4 and −5: their product is 20 and sum is −9.', 'x² − 4x − 5x + 20 = 0 → x(x − 4) − 5(x − 4) = 0.', 'Factorise: (x − 4)(x − 5) = 0.', 'Set each factor equal to zero: x = 4 or x = 5. Include both roots.']},
        {question: 'Solve x² = 5x + 6. Show your working.', hint: 'First put all the terms on one side.', answer: 'x = 6 or x = −1.', steps: ['Subtract 5x and 6 from both sides: x² − 5x − 6 = 0.', 'Use −6 and 1: their product is −6 and sum is −5.', 'x² − 6x + x − 6 = 0 → x(x − 6) + 1(x − 6) = 0.', 'Factorise: (x − 6)(x + 1) = 0. So x = 6 or x = −1.', 'Check in the original equation: 36 = 30 + 6 and 1 = −5 + 6. Both roots work.']}
      ]
    },
    {
      topic: 'Coordinate geometry', short: 'Coordinates',
      question: 'What is the distance between (1, 2) and (4, 6)?',
      choices: ['5 units', '7 units', '25 units'], correct: 0,
      explanation: 'The coordinate differences are 3 and 4. Distance = √(3² + 4²) = √25 = 5 units.',
      tip: 'Square both coordinate differences, add them, then take the square root.',
      practice: [
        {question: 'Find the distance between A(−2, 1) and B(2, 4). Show your substitution in the distance formula.', hint: 'The first difference is 2 − (−2), not 2 − 2.', answer: 'AB = 5 units.', steps: ['Use AB = √((x₂ − x₁)² + (y₂ − y₁)²). Here A is (−2, 1) and B is (2, 4).', 'Substitute carefully: AB = √((2 − (−2))² + (4 − 1)²).', 'Subtracting a negative adds it: 2 − (−2) = 4. The other difference is 3.', 'Square both differences: AB = √(4² + 3²) = √(16 + 9) = √25.', 'Take the square root: AB = 5 units. The distance is positive.']},
        {question: 'Find the distance between P(−3, −2) and Q(5, 4). Show your working.', hint: 'Subtract each negative coordinate carefully before squaring.', answer: 'PQ = 10 units.', steps: ['Use PQ = √((5 − (−3))² + (4 − (−2))²).', 'The differences are 8 and 6, so PQ = √(8² + 6²).', 'PQ = √(64 + 36) = √100.', 'Therefore PQ = 10 units. Keep the squares on both differences.']},
        {question: 'A(1, 2), B(4, 6), C(4, 2). Use squared side lengths to show that triangle ABC is right-angled.', hint: 'Compare AB² with AC² + BC².', answer: 'Triangle ABC is right-angled at C.', steps: ['AB² = (4 − 1)² + (6 − 2)² = 9 + 16 = 25.', 'AC² = (4 − 1)² + (2 − 2)² = 9. BC² = (4 − 4)² + (6 − 2)² = 16.', 'Compare the squared lengths: AC² + BC² = 9 + 16 = 25 = AB².', 'By the converse of Pythagoras’ theorem, the triangle is right-angled. AB is the hypotenuse, so the right angle is at C.']}
      ]
    },
    {
      topic: 'Trigonometry', short: 'Trigonometry',
      question: 'If sin θ = 3/5 and θ is acute, what is cos θ?',
      choices: ['2/5', '4/5', '5/3'], correct: 1,
      explanation: 'sin² θ + cos² θ = 1. So cos² θ = 1 − 9/25 = 16/25. For an acute angle, cos θ = 4/5.',
      tip: 'Use sin² θ + cos² θ = 1. For an acute angle, take the positive root.',
      practice: [
        {question: 'If sin θ = 5/13 and θ is acute, find cos θ and tan θ. Explain why you take the positive root.', hint: 'Use sin² θ + cos² θ = 1, then tan θ = sin θ / cos θ.', answer: 'cos θ = 12/13 and tan θ = 5/12.', steps: ['Use sin² θ + cos² θ = 1. Substitute sin θ = 5/13.', 'cos² θ = 1 − (5/13)² = 1 − 25/169 = 144/169.', 'Take the square root. Since θ is acute, cos θ is positive, so cos θ = 12/13.', 'Use tan θ = sin θ / cos θ = (5/13) / (12/13).', 'Cancel the common denominator: tan θ = 5/12.']},
        {question: 'If cos θ = 8/17 and θ is acute, find sin θ and tan θ.', hint: 'First use sin² θ + cos² θ = 1. Then divide sine by cosine.', answer: 'sin θ = 15/17 and tan θ = 15/8.', steps: ['sin² θ = 1 − cos² θ = 1 − (8/17)².', 'sin² θ = 1 − 64/289 = 225/289.', 'Since θ is acute, take the positive root: sin θ = 15/17.', 'tan θ = (15/17) / (8/17) = 15/8.']},
        {question: 'If tan θ = 3/4 and θ is acute, find sin θ and cos θ.', hint: 'Use a right triangle with opposite side 3 and adjacent side 4.', answer: 'sin θ = 3/5 and cos θ = 4/5.', steps: ['tan θ = opposite / adjacent. Choose opposite side 3 and adjacent side 4 in a right triangle.', 'By Pythagoras’ theorem, the hypotenuse is √(3² + 4²) = 5.', 'sin θ = opposite / hypotenuse = 3/5.', 'cos θ = adjacent / hypotenuse = 4/5. These values also satisfy sin² θ + cos² θ = 1.']}
      ]
    }
  ],
  '12': [
    {
      topic: 'Chain rule', short: 'Derivatives',
      question: 'If y = (2x + 1)³, what is dy/dx?',
      choices: ['3(2x + 1)²', '6(2x + 1)²', '6(2x + 1)'], correct: 1,
      explanation: 'Differentiate the outside: 3(2x + 1)². Then multiply by the derivative of 2x + 1, which is 2. The answer is 6(2x + 1)².',
      tip: 'Differentiate the outside, then multiply by the derivative of the inside.',
      practice: [
        {question: 'Differentiate y = (3x + 2)².', hint: 'The derivative of the inside expression is 3.', answer: 'dy/dx = 2(3x + 2) × 3 = 6(3x + 2).'},
        {question: 'Differentiate y = cos(2x).', hint: 'The derivative of cos u is −sin u. Also differentiate 2x.', answer: 'dy/dx = −sin(2x) × 2 = −2sin(2x).'},
        {question: 'Differentiate y = √(5x + 1), for x > −1/5.', hint: 'Write the square root as (5x + 1)^(1/2).', answer: 'dy/dx = (1/2)(5x + 1)^(−1/2) × 5 = 5 / (2√(5x + 1)).'}
      ]
    },
    {
      topic: 'Definite integrals', short: 'Integrals',
      question: 'What is ∫₀¹ 2x dx?',
      choices: ['0', '1', '2'], correct: 1,
      explanation: 'An antiderivative of 2x is x². Substitute the upper limit, then subtract the lower limit: 1² − 0² = 1.',
      tip: 'Find an antiderivative. Use its value at the upper limit minus its value at the lower limit.',
      practice: [
        {question: 'Evaluate ∫₀² x dx.', hint: 'An antiderivative is x²/2.', answer: '[x²/2]₀² = 4/2 − 0 = 2.'},
        {question: 'Evaluate ∫₁³ (2x + 1) dx.', hint: 'An antiderivative is x² + x. Use both limits.', answer: '[x² + x]₁³ = (9 + 3) − (1 + 1) = 10.'},
        {question: 'Evaluate ∫₀¹ (3x² − 2x) dx.', hint: 'An antiderivative is x³ − x².', answer: '[x³ − x²]₀¹ = (1 − 1) − (0 − 0) = 0.'}
      ]
    },
    {
      topic: 'Conditional probability', short: 'Probability',
      question: 'A fair die is rolled. Given that the result is even, what is the probability it is 6?',
      choices: ['1/6', '1/2', '1/3'], correct: 2,
      explanation: 'The condition leaves only 2, 4 and 6 as possible outcomes. One of these three is 6, so the probability is 1/3.',
      tip: 'Use the condition to narrow the possible outcomes before finding the probability.',
      practice: [
        {question: 'A fair die is rolled. Given that the result is greater than 3, find the probability it is 6.', hint: 'List the outcomes allowed by the condition.', answer: 'The possible outcomes are 4, 5 and 6. The probability is 1/3.'},
        {question: 'A bag has 3 red and 2 blue balls. Two are drawn without replacement. Given that the first is red, find the probability the second is blue.', hint: 'After the red ball is removed, how many balls remain?', answer: 'There are 4 balls left, including 2 blue balls. The probability is 2/4 = 1/2.'},
        {question: 'Two fair coins are tossed. Given that at least one is a head, find the probability both are heads.', hint: 'The condition excludes TT. List the remaining outcomes.', answer: 'The possible outcomes are HH, HT and TH. One has two heads, so the probability is 1/3.'}
      ]
    }
  ]
};
