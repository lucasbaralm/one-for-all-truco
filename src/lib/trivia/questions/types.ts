/** 1 = almost everybody knows, 2 = takes some thinking, 3 = for whoever really likes the subject. */
export type Difficulty = 1 | 2 | 3;
/** Difficulty, question, the RIGHT answer, and three wrong ones (they are shuffled for every match). */
export type RawQuestion = readonly [level: Difficulty, text: string, right: string, wrong1: string, wrong2: string, wrong3: string];
