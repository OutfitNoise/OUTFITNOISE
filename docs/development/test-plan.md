# Test plan for everything that needs real people

Status: no test with people has taken place. All targets on this page are **not yet tested**. There are no test persons, no stylists and no measurements from people.

Before each test: get consent, show only your own or synthetic photos, delete raw data after the evaluation.

## A. Three interaction concepts

| Point | Definition |
| --- | --- |
| Material | The clickable prototype was removed from the repository, because it showed the old design. Before the test, build one page for each concept. Give each person another of the six orders. |
| Concepts | A: large favourite with two alternatives. B: three equal looks. C: built around one fixed piece. |
| Participants | At least 12, so each order twice. No previous knowledge. |
| Task | "Choose what you wear today." No help, no other words. |
| Measurement | Seconds until the choice, wrong taps, steps back, confidence from 1 to 5. Record the screen and take the values from the recording. |
| Decision | The concept with the shortest mean time wins, if its confidence is at most 0.5 points below the best. In a tie, the one with fewer elements wins. |

For now the app uses concept A. This is a design decision, not a test result.

## B. 20 seconds in the morning

- **Target:** at least 9 of 10 new people choose, swap one pair of shoes and tap "Worn today" in 20 seconds.
- **Procedure:** profile and wardrobe are set up, the app is open. Sentence to the person: "You want to leave now. Take other shoes and confirm your outfit."
- **Clock:** from the last word of the sentence until "Entered for today" appears. Record the screen, do not stop the time by hand.

## C. Finding the shoe change without an explanation

- **Target:** 19 of 20 find it at the first attempt, ten with the left and ten with the right hand.
- **Failed attempt:** first tap outside the picture of the shoes and "Swap a piece".

## D. A look in the mirror

- **Target:** after three seconds, 18 of 20 owners recognise jacket and trousers among similar own pieces from a distance of one metre.
- **Procedure:** own smartphone, own photos, then present four similar pieces to choose from.

## E. Blind comparison with a stylist

1. At least 20 owners, five situations each that they have not seen before, from weather, occasion and availability.
2. App and stylist get the same available pieces, preferences, reference looks, weather data and occasions. Both give exactly one favourite.
3. Both looks appear in the same collage, in random order, without their origin. The person who shows the pictures does not know the assignment.
4. Answers: left, right, equally good, neither. **Equally good** and **neither** do not count as a win.
5. Evaluation per person and in total. **Target:** the app wins in at least two of three cases of all pairs shown.
6. Record separately: what was really worn? Would the person choose it again in the evening?

| Person | Situation | Left is (sealed) | Choice | Worn | Again in the evening |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

## F. What does the photo really show?

Needs a real provider and real photos. Both cost money and hand over data, so only after your approval.

- Photograph 50 own pieces and write down the attributes by hand first.
- Count per attribute: correct, wrong, marked as unknown, number of corrections.
- 10 outfit photos: count found, missed and invented pieces, crops that you must adjust, and wrong brands.
- A wrong value marked as "recognised" counts twice as much as "unknown".
- Do the same photos once in English and once in German, and compare the values.

## G. Devices

| Device | To check | Status |
| --- | --- | --- |
| iPhone, Safari and installed app | safe areas, keyboard, camera, VoiceOver | not yet tested |
| Android, Chrome and installed app | camera, back gesture, TalkBack, sharing a photo from the gallery and a link from a shop app, long press on the icon | not yet tested. `tests/e2e/share.spec.ts` sends the same form as the phone, but not from the share menu |
| Tablet, landscape | arrangement, focus | only simulated |

Procedure for the screen reader: listen to the look, replace the shoes, undo, confirm wearing. Only the changed selection may be announced. After closing, the focus is on the shoes again. Repeat it after a change of the language: the voice must change with it.

## H. Native reader for each language

- **Target:** a native speaker reads every page once in English and once in German and finds no wrong, stiff or unclear text.
- **Procedure:** sign-in, onboarding, Today, Closet, one piece, rating, conversation, settings, error messages, email. Write down the page and the sentence.
- **Status:** not yet tested. The texts were written and checked by software only.
