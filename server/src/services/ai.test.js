import test from 'node:test';
import assert from 'node:assert/strict';
import { moderate, answerQuestion, inningsSummary } from './ai.js';

test('baseline moderation blocks abusive phrases', async () => {
  assert.equal(await moderate('kill yourself'), false);
  assert.equal(await moderate('good luck today'), true);
});

test('Ask Match answers verified run and wicket facts without hallucinating', async () => {
  const facts=[{runs:42,wickets:3,overs:'4.3',runRate:'9.69',topScorer:null,balls:27}];
  assert.match(await answerQuestion('What is the current score?',facts), /42\/3/);
  assert.match(await answerQuestion('How many wickets have fallen?',facts), /3 wickets/);
  assert.match(await answerQuestion('What is the run rate?',facts), /9\.69/);
  assert.match(await answerQuestion('Who is the top scorer?',facts), /can't determine/i);
});

test('innings summary has exactly three verified highlights', async () => {
  const balls=[
    {runs:4,legal:true,wicket:false},
    {runs:6,legal:true,wicket:false},
    {runs:0,legal:true,wicket:true},
  ];
  const result=await inningsSummary(balls);
  assert.equal(result.highlights.length,3);
  assert.match(result.summary,/10\/1/);
});
