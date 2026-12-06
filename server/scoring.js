function percent(fraction) { return Math.round(fraction * 10_000) / 100; }

export function scoreAttempt(snapshot, answers) {
  const answersById = new Map(answers.map(answer => [answer.question_id,answer]));
  const questions = snapshot.questions.map(question => {
    const result = answersById.get(question.id);
    const answer = result?.option_index ?? null;
    const graded = result?.graded;
    return {
      id: question.id, prompt: question.prompt, options: question.options, skill: question.skill,
      skillName: question.skillName, answer, expected: question.correct,
      correct: graded ? graded.passed===graded.total : answer === question.correct,
      ...(graded ? { graded } : {}), explanation: question.explanation,
      explanationForAnswer: question.distractors[answer] || null,
    };
  });
  const statistics = new Map();
  for (const question of questions) {
    const counts = statistics.get(question.skill) || { name:question.skillName,total:0,correct:0 };
    counts.total++;
    if (question.correct) counts.correct++;
    statistics.set(question.skill, counts);
  }
  const count = key => statistics.get(key);
  const skills = snapshot.requirements.map(skill => {
    const result = count(skill.slug);
    return { ...skill, attempted: result?.total || 0, correct: result?.correct || 0,
      percent: result ? percent(result.correct / result.total) : null };
  });
  const checked = skills.filter(skill => skill.percent !== null);
  const weight = skill => skill.required ? 2 : 1;
  const ratio = checked.reduce((sum,skill)=>sum+skill.correct/skill.attempted*weight(skill),0);
  const totalWeight = checked.reduce((sum,skill)=>sum+weight(skill),0);
  const diagnostic = snapshot.diagnostic ? [...statistics].map(([slug,skill]) =>
    ({ slug,name:skill.name,percent:percent(skill.correct/skill.total) })) : [];
  return {
    score: totalWeight ? percent(ratio / totalWeight) : null,
    diagnosticScore: snapshot.diagnostic && questions.length ? percent(questions.filter(item=>item.correct).length/questions.length) : null,
    checked: checked.length, total: skills.length, skills, questions, diagnostic,
  };
}
