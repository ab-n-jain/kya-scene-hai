// Only imported by the server. Guests get the list once it unlocks.
import { Mission } from "./rules";
const list = `The Influencer|Get three people to pose for a photo looking in completely different directions.
The Copycat|Get someone to unknowingly copy three of your gestures.
The Secret Handshake|Create a secret handshake with someone and convince them to teach it to another guest.
The Bollywood Star|Get someone to recreate an iconic Bollywood movie scene with you.
The Dance Instructor|Invent an absurd dance move and get three people to perform it.
The Matchmaker|Convince two guests that they would make excellent business partners and get them to discuss a business idea.
The Grand Debate|Get at least three people into a serious debate about whether a samosa is technically a sandwich.
The Puppet Master|Get three different people to bring you something without leaving your seat.
The Human Echo|Get someone to say the exact same sentence as you three times during the evening.
The Standing Ovation|Get at least five people to applaud something extremely ordinary.
The Imaginary Photographer|Get four people to pose for a group photo before revealing you're holding a completely unrelated object instead of a phone.
The Musical Conductor|Get three people to sing a song together without any music playing.
The Human Train|Get four people to follow you around the room in a single-file line.
The Award Ceremony|Present someone with a completely made-up award and get them to deliver an acceptance speech.
The Language Barrier|Get someone to explain the meaning of a perfectly ordinary word, such as chair or spoon, in great detail.
The Fake Tradition|Invent a bizarre New Year's tradition and convince at least three guests to participate in it.
The Secret Code|Get four different people to say the word Pineapple without saying it yourself.
The Personal Assistant|Get someone to hold an ordinary object for you for at least five minutes while you continue socialising.
The Time Capsule|Get three guests to record a short video message addressed to their future selves in 2030.
The Karan Johar|Get two guests to participate in an impromptu rapid-fire interview and declare a winner.
The Background Dancer|Appear as a background dancer in three different videos being recorded by other guests.
The Antakshari Agent|Get three people to spontaneously start playing Antakshari without using the word Antakshari.
The Baraati|Get at least three people to perform a proper Indian wedding dance to a completely non-wedding song.
The Secret Society|Recruit four guests into a fictional exclusive club and establish an official club rule.
The Election Campaign|Organise an election for the unofficial President of the Party and get at least five people to vote.
The Lost Tourist|Get someone to give you a guided tour of the party venue, including at least three different locations.
The Courtroom Drama|Put someone on trial for a ridiculous party-related offence. Recruit a judge, a lawyer and a witness.
The Reverse Psychologist|Convince someone to do something harmless by telling them they probably cannot do it.
The International Diplomat|Get two people to formally shake hands and agree to a completely unnecessary peace treaty.
The Fake Documentary|Interview three guests on camera about their experience at the party as if they are contestants on Bigg Boss.
The Double Agent|Convince another guest that you know their secret mission and get them to voluntarily give you a hint about it.`;
export const missions: Mission[] = list.split("\n").map((line, i) => {
  const [title, text] = line.split("|");
  return { id: i + 1, title, text };
});
