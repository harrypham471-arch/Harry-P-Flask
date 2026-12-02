"use strict";

(() => {
  const form = document.querySelector("#guess-who-form");
  if (!form) {
    return;
  }

  const input = document.querySelector("#guess-who-input");
  const characterList = document.querySelector("#guess-who-characters");
  const clue = document.querySelector("#guess-who-clue");
  const feedback = document.querySelector("#guess-who-feedback");
  const progress = document.querySelector("#guess-who-progress");
  const tries = document.querySelector("#guess-who-tries");
  const scoreDisplay = document.querySelector("#guess-who-score");
  const bestDisplay = document.querySelector("#guess-who-best");
  const submitButton = document.querySelector("#guess-who-submit");
  const answer = document.querySelector("#guess-who-answer");
  const answerImage = document.querySelector("#guess-who-answer-image");
  const answerName = document.querySelector("#guess-who-answer-name");
  const scoreStorageKey = `jjba-guess-who-score:${form.dataset.username}`;
  const bestStorageKey = `jjba-guess-who-best:${form.dataset.username}`;

  let characters = [];
  let currentCharacter = null;
  let roundNumber = 0;
  let incorrectGuesses = 0;
  let roundFinished = false;
  let clueTokens = [];
  let protectedWordIndexes = new Set();
  let hiddenWordIndexes = new Set();
  let revealQueue = [];
  let score = 0;
  let personalBest = 0;
  let scoreNotice = "";

  function loadScore() {
    personalBest = loadSavedNumber(bestStorageKey);
    bestDisplay.textContent = String(personalBest);

    try {
      const savedScore = window.localStorage.getItem(scoreStorageKey);
      if (savedScore !== null) {
        const parsedScore = Number(savedScore);
        if (!Number.isSafeInteger(parsedScore) || parsedScore < 0) {
          scoreNotice = "Your saved score was invalid and has been reset.";
        } else {
          score = parsedScore;
        }
      }
    } catch (error) {
      scoreNotice = "Your score can't be saved in this browser; it will reset when you leave.";
    }
    scoreDisplay.textContent = String(score);
  }

  function loadSavedNumber(storageKey) {
    try {
      const savedValue = window.localStorage.getItem(storageKey);
      if (savedValue !== null) {
        const parsedValue = Number(savedValue);
        if (Number.isSafeInteger(parsedValue) && parsedValue >= 0) {
          return parsedValue;
        }
      }
    } catch (error) {
      scoreNotice = "Your score can't be saved in this browser; it will reset when you leave.";
    }
    return 0;
  }

  function saveScore() {
    try {
      window.localStorage.setItem(scoreStorageKey, String(score));
      window.localStorage.setItem(bestStorageKey, String(personalBest));
    } catch (error) {
      scoreNotice = "Your score can't be saved in this browser; it will reset when you leave.";
    }
  }

  async function loadCharacters() {
    const partFiles = Array.from({ length: 9 }, (_, index) => `part_${index + 1}.html`);
    const parts = await Promise.all(partFiles.map(async (file) => {
      const response = await fetch(file);
      if (!response.ok) {
        throw new Error(`Could not load ${file} (${response.status}).`);
      }

      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const cards = page.querySelectorAll('[aria-labelledby$="-characters"] .character-card');
      return Array.from(cards, (card) => {
        const name = card.querySelector("summary")?.textContent.trim();
        const image = card.querySelector(".character-image");
        const description = card.querySelector("p")?.cloneNode(true);
        description?.querySelector("strong")?.remove();

        if (!name || !description?.textContent.trim()) {
          throw new Error(`A character profile in ${file} is missing its name or description.`);
        }

        return {
          name,
          description: description.textContent.trim(),
          image: image?.getAttribute("src") || "",
          imageAlt: image?.getAttribute("alt") || name,
        };
      });
    }));

    characters = parts.flat();
    if (characters.length === 0) {
      throw new Error("No character profiles were found.");
    }

    const names = new Map();
    characters.forEach(({ name }) => {
      const normalizedName = name.toLocaleLowerCase();
      if (!names.has(normalizedName)) {
        names.set(normalizedName, name);
      }
    });

    names.forEach((name) => {
      const option = document.createElement("option");
      option.value = name;
      characterList.append(option);
    });
  }

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function normalizeWord(word) {
    return word
      .toLocaleLowerCase()
      .replace(/['’]s$/u, "")
      .replace(/[^a-z0-9]/gi, "");
  }

  function prepareClue() {
    clueTokens = currentCharacter.description.match(/\S+|\s+/g) || [];
    protectedWordIndexes = new Set();
    hiddenWordIndexes = new Set();
    const nameWords = new Set([
      normalizeWord(currentCharacter.name),
      ...(currentCharacter.name.match(/\S+/g) || []).map(normalizeWord),
      ...(currentCharacter.name.match(/[a-z0-9]+/gi) || []).map(normalizeWord),
    ]);
    const revealableIndexes = [];
    let wordIndex = 0;

    clueTokens.forEach((token) => {
      if (/^\s+$/.test(token)) {
        return;
      }

      if (nameWords.has(normalizeWord(token))) {
        protectedWordIndexes.add(wordIndex);
      } else {
        revealableIndexes.push(wordIndex);
      }
      wordIndex += 1;
    });

    revealQueue = shuffle(revealableIndexes);
    const initiallyHidden = Math.ceil(revealQueue.length * 0.4);
    revealQueue = revealQueue.slice(0, initiallyHidden);
    revealQueue.forEach((index) => hiddenWordIndexes.add(index));
  }

  function renderClue() {
    clue.replaceChildren();
    let wordIndex = 0;

    clueTokens.forEach((token) => {
      if (/^\s+$/.test(token)) {
        clue.append(document.createTextNode(token));
        return;
      }

      if (
        !protectedWordIndexes.has(wordIndex)
        && !hiddenWordIndexes.has(wordIndex)
      ) {
        clue.append(document.createTextNode(token));
      } else {
        const maskedWord = document.createElement("span");
        maskedWord.className = "guess-who-redacted";
        maskedWord.setAttribute("aria-label", "hidden word");
        maskedWord.textContent = token.replace(/\S/g, "█");
        clue.append(maskedWord);
      }
      wordIndex += 1;
    });
  }

  function revealMore() {
    const revealCount = Math.ceil(revealQueue.length / (4 - incorrectGuesses));
    for (let index = 0; index < revealCount; index += 1) {
      hiddenWordIndexes.delete(revealQueue.shift());
    }
    renderClue();
  }

  function revealAllExceptName() {
    hiddenWordIndexes.clear();
    revealQueue = [];
    renderClue();
  }

  function revealAnswer() {
    hiddenWordIndexes.clear();
    protectedWordIndexes.clear();
    revealQueue = [];
    renderClue();
  }

  function hideAnswer() {
    answer.hidden = true;
    answerImage.removeAttribute("src");
    answerImage.removeAttribute("alt");
    answerName.textContent = "";
  }

  function showAnswer() {
    answerImage.src = currentCharacter.image;
    answerImage.alt = currentCharacter.imageAlt;
    answerName.textContent = currentCharacter.name;
    answer.hidden = false;
  }

  function startRound() {
    const availableCharacters = currentCharacter
      ? characters.filter(
        ({ name }) => name.toLocaleLowerCase() !== currentCharacter.name.toLocaleLowerCase(),
      )
      : characters;
    if (availableCharacters.length === 0) {
      throw new Error("At least two different characters are needed to play.");
    }

    currentCharacter = availableCharacters[Math.floor(Math.random() * availableCharacters.length)];
    roundNumber += 1;
    incorrectGuesses = 0;
    roundFinished = false;
    hideAnswer();
    progress.textContent = `Character ${roundNumber}`;
    prepareClue();
    renderClue();
    tries.textContent = "Three tries remaining";
    feedback.textContent = scoreNotice;
    input.value = "";
    input.disabled = false;
    submitButton.disabled = false;
    submitButton.textContent = "Submit guess";
    input.focus();
  }

  function finishRound(message) {
    roundFinished = true;
    input.disabled = true;
    submitButton.textContent = "Next character";
    tries.textContent = incorrectGuesses === 1
      ? "1 incorrect guess"
      : `${incorrectGuesses} incorrect guesses`;
    feedback.textContent = scoreNotice ? `${message} ${scoreNotice}` : message;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    if (roundFinished) {
      startRound();
      return;
    }

    const selectedName = input.value.trim().toLocaleLowerCase();
    const selectedCharacter = characters.find(
      ({ name }) => name.toLocaleLowerCase() === selectedName,
    );
    if (!selectedCharacter) {
      feedback.textContent = "Choose a character from the suggestions before submitting.";
      input.focus();
      return;
    }

    if (selectedCharacter.name.toLocaleLowerCase() === currentCharacter.name.toLocaleLowerCase()) {
      score += 1;
      const isNewBest = score > personalBest;
      if (isNewBest) {
        personalBest = score;
        bestDisplay.textContent = String(personalBest);
      }
      scoreDisplay.textContent = String(score);
      saveScore();
      revealAnswer();
      showAnswer();
      const bestMessage = isNewBest ? " New personal best!" : "";
      finishRound(`Correct! It was ${currentCharacter.name}. You earned a point.${bestMessage}`);
      return;
    }

    incorrectGuesses += 1;
    input.value = "";
    if (incorrectGuesses >= 3) {
      revealAllExceptName();
      finishRound(`No more tries. The character was ${currentCharacter.name}.`);
      return;
    }

    revealMore();
    const remainingTries = 3 - incorrectGuesses;
    tries.textContent = `${remainingTries} ${remainingTries === 1 ? "try" : "tries"} remaining`;
    feedback.textContent = `Not quite. More of the description is revealed; ${remainingTries} ${remainingTries === 1 ? "try" : "tries"} left.`;
  });

  loadScore();
  loadCharacters()
    .then(() => startRound())
    .catch((error) => {
      progress.textContent = "The game couldn't load.";
      feedback.textContent = error.message;
      input.disabled = true;
      submitButton.disabled = true;
    });
})();
