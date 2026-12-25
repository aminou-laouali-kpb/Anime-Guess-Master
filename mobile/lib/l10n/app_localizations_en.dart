// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'AnimeWho';

  @override
  String get homeTagline => 'Anime deduction duel';

  @override
  String get homeNicknameLabel => 'Nickname';

  @override
  String get homeEdit => 'Edit';

  @override
  String get homeQuickPlay => 'Quick match';

  @override
  String get homeCreatePrivate => 'Create a private game';

  @override
  String get homeJoinWithCode => 'Join with a code';

  @override
  String get homeVsComputer => 'Against the computer';

  @override
  String get homeLeaderboard => 'Leaderboard';

  @override
  String get homeHowToPlay => 'How to play';

  @override
  String get homeShop => 'Shop';

  @override
  String get homeDailyChest => 'Daily chest';

  @override
  String get nameDialogTitle => 'Choose your fighter name';

  @override
  String get nameDialogBody => 'What name will you carry into the arena?';

  @override
  String get nameHint => 'e.g. NightRonin';

  @override
  String get saveAndContinue => 'Save and continue';

  @override
  String get joinDialogTitle => 'Join a private game';

  @override
  String get joinDialogBody =>
      'Enter the 6-character code your opponent gave you.';

  @override
  String get joinCodeLabel => 'Game code';

  @override
  String get joinSubmit => 'Enter the arena';

  @override
  String get botDialogTitle => 'Against the computer';

  @override
  String get botDialogBody =>
      'Practise on your own. These games don’t count towards the leaderboard.';

  @override
  String get botEasy => 'Easy';

  @override
  String get botEasyHint => 'Asks random questions and guesses too early.';

  @override
  String get botNormal => 'Normal';

  @override
  String get botNormalHint => 'Plays well, but not perfectly.';

  @override
  String get botHard => 'Hard';

  @override
  String get botHardHint => 'Always picks the best question.';

  @override
  String get howToTitle => 'How to play';

  @override
  String get howTo1 =>
      '1. Choose: each player secretly picks one of the 24 characters on the board.';

  @override
  String get howTo2 =>
      '2. Deduce: take turns asking yes / no questions about your opponent’s secret character (e.g. “Does your character have pink hair?”).';

  @override
  String get howTo3 =>
      '3. Eliminate: after each answer, tap the characters on your board to rule them out. Tap them again to bring them back.';

  @override
  String get howTo4 =>
      '4. Win: when you think you know, use your turn to guess! A wrong guess costs a life, and you lose after 3 lost lives. Every turn is timed: run out of time and you also lose a life.';

  @override
  String get understood => 'Got it';

  @override
  String get cancel => 'Cancel';

  @override
  String get close => 'Close';

  @override
  String get back => 'Back';

  @override
  String get continueLabel => 'Continue';

  @override
  String get notNow => 'Not now';

  @override
  String get queueSearching => 'Looking for an opponent';

  @override
  String get lobbyWaiting => 'Waiting for an opponent';

  @override
  String queuePosition(int position) {
    return 'Position in the queue: $position';
  }

  @override
  String get queuePositionUnknown => 'Position in the queue: …';

  @override
  String get lobbySendCode =>
      'Send this code to the person you want to play with.';

  @override
  String get queueNobodyYet => 'Nobody yet? Practise while you wait.';

  @override
  String get queuePlayBot => 'Play against the computer';

  @override
  String get lobbyCodeLabel => 'Game code';

  @override
  String get copyCode => 'Copy the code';

  @override
  String get codeCopied => 'Code copied!';

  @override
  String get selectionTitle => 'Choose your secret character';

  @override
  String get selectionWaiting => 'Waiting for your opponent';

  @override
  String selectionCountdown(int seconds) {
    return '$seconds s left — or we’ll pick for you';
  }

  @override
  String get confirmChoice => 'Confirm my choice';

  @override
  String get waitingOpponent => 'Waiting for your opponent…';

  @override
  String get versus => 'VS';

  @override
  String get opponentDefault => 'Opponent';

  @override
  String get leaveTooltip => 'Leave the game';

  @override
  String get leaveTitle => 'Leave the game?';

  @override
  String get leaveBodyLoss =>
      'Your opponent will win and this game will count as a loss in your statistics.';

  @override
  String get leaveBodyNoLoss =>
      'You’ll go back to the home screen and your opponent will be told.';

  @override
  String get keepPlaying => 'Keep playing';

  @override
  String get abandon => 'Leave';

  @override
  String get yourTurn => 'Your turn';

  @override
  String get opponentTurn => 'Opponent’s turn';

  @override
  String get opponentDisconnectedBanner =>
      'Opponent disconnected — waiting for them…';

  @override
  String secondsShort(int seconds) {
    return '$seconds s';
  }

  @override
  String livesSemantics(String name, int lives) {
    return '$name: $lives of 3 lives';
  }

  @override
  String get you => 'You';

  @override
  String youWithCharacter(String name) {
    return 'You · $name';
  }

  @override
  String get askShort => 'Ask';

  @override
  String get askLong => 'Ask a question';

  @override
  String get guessAction => 'Guess';

  @override
  String get logTitle => 'History';

  @override
  String get closeLog => 'Close history';

  @override
  String get questionReceived => 'Question received!';

  @override
  String answerWithin(int seconds) {
    return 'Answer within $seconds s or lose a life';
  }

  @override
  String yourCharacterIs(String name, String universe) {
    return 'Your character: $name ($universe)';
  }

  @override
  String get answerHonestly =>
      'Answer honestly: your character and all your answers will be revealed at the end.';

  @override
  String get yesUpper => 'YES';

  @override
  String get noUpper => 'NO';

  @override
  String get waitingAnswer => 'Waiting for the answer…';

  @override
  String opponentHasSeconds(int seconds) {
    return 'Your opponent has $seconds s to answer';
  }

  @override
  String get askVerifiedHelp =>
      'The game answers for you from the character’s sheet: no lying possible.';

  @override
  String get askFreeHelp =>
      'Your opponent answers this one: you can check the answer at the end of the game.';

  @override
  String get verifiedTab => 'Verified question';

  @override
  String get freeTab => 'Free question';

  @override
  String get pickValueHint => 'Pick a possible answer above.';

  @override
  String get freeQuestionHint => 'e.g. Does your character fight with a sword?';

  @override
  String get send => 'Send';

  @override
  String get guessTitle => 'Your guess';

  @override
  String get guessBody =>
      'Pick a character, then confirm. A wrong guess costs you 1 life!';

  @override
  String get searchCharacter => 'Search for a character…';

  @override
  String get noCharacterLeft =>
      'No characters left! Bring one back on your board first.';

  @override
  String noMatch(String query) {
    return 'No character matches “$query”.';
  }

  @override
  String guessConfirmPrompt(String name) {
    return 'Guess $name?';
  }

  @override
  String get tapToChoose => 'Tap a character to choose it.';

  @override
  String get confirm => 'Confirm';

  @override
  String get noActionYet => 'Nothing has happened yet.';

  @override
  String answerToast(String answer) {
    return 'Answer: $answer';
  }

  @override
  String ruledOutCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count characters don’t match.',
      one: '1 character doesn’t match.',
    );
    return '$_temp0';
  }

  @override
  String get eliminateThem => 'Rule out';

  @override
  String get mySecretTitle => 'Your secret character';

  @override
  String get mySecretBody => 'This is who your opponent has to guess.';

  @override
  String get attrHair => 'Hair';

  @override
  String get attrEyes => 'Eyes';

  @override
  String get attrGender => 'Gender';

  @override
  String get attrAge => 'Age';

  @override
  String get attrSpecies => 'Species';

  @override
  String get attrAlignment => 'Side';

  @override
  String get attrRole => 'Role';

  @override
  String get attrUniverse => 'Universe';

  @override
  String roleLine(String role) {
    return '$role role';
  }

  @override
  String get qHairBald => 'Is your character bald?';

  @override
  String qHair(String value) {
    return 'Does your character have $value hair?';
  }

  @override
  String qEyes(String value) {
    return 'Does your character have $value eyes?';
  }

  @override
  String get qFemale => 'Is your character a woman?';

  @override
  String get qMale => 'Is your character a man?';

  @override
  String qAge(String value) {
    return 'Is your character $value?';
  }

  @override
  String qSpecies(String value) {
    return 'Is your character’s species “$value”?';
  }

  @override
  String qAlignment(String value) {
    return 'Is your character $value?';
  }

  @override
  String qRole(String value) {
    return 'Is your character a $value character?';
  }

  @override
  String qUniverse(String value) {
    return 'Is your character from “$value”?';
  }

  @override
  String get logVerified => 'Verified';

  @override
  String get logUnverified => 'Unverified';

  @override
  String logAsker(String name) {
    return '$name:';
  }

  @override
  String get logAnswer => 'Answer:';

  @override
  String get answerYesLower => 'yes';

  @override
  String get answerNoLower => 'no';

  @override
  String logGuessed(String name) {
    return '$name guessed:';
  }

  @override
  String get logMissed => 'Wrong! One life lost.';

  @override
  String logTimeout(String name) {
    return '$name: out of time — one life lost.';
  }

  @override
  String get victoryByForfeit => 'Win by forfeit';

  @override
  String get victory => 'Victory!';

  @override
  String get defeat => 'Defeat';

  @override
  String get outOfLivesMe => 'You have no lives left!';

  @override
  String get outOfLivesOpponent => 'Your opponent has no lives left!';

  @override
  String get guessedRight => 'Good guess!';

  @override
  String get opponentGuessed => 'Your opponent guessed your character!';

  @override
  String get opponentQuit => 'Your opponent left the game.';

  @override
  String ratingLine(int rating, String delta) {
    return 'Rating: $rating ($delta)';
  }

  @override
  String get unranked => 'Unranked game — counted in your statistics';

  @override
  String get trainingGame => 'Practice game — not counted in the leaderboard';

  @override
  String get theirSecret => 'Their secret character:';

  @override
  String get acceptRematch => 'Accept the rematch';

  @override
  String get rematch => 'Rematch';

  @override
  String get backHome => 'Back to home';

  @override
  String get recapTitle => 'Game recap';

  @override
  String recapCompare(String name) {
    return 'Compare your opponent’s “unverified” answers with $name’s sheet above.';
  }

  @override
  String shardsEarned(int count) {
    return '+$count Shards earned';
  }

  @override
  String get doubleShards => '▶ Double my Shards';

  @override
  String get noVideo => 'No video available';

  @override
  String get shardsDoubled => 'Shards doubled!';

  @override
  String get connectionLost => 'Connection lost: reconnecting…';

  @override
  String get connectionReplacedTitle => 'Connection interrupted';

  @override
  String get connectionReplacedBody =>
      'This game was opened on another device or in another tab.';

  @override
  String get resumeHere => 'Resume here';

  @override
  String get noticeGameNotRecovered =>
      'Connection lost. Your game could not be recovered.';

  @override
  String noticeCharacterAssigned(String name) {
    return 'Time’s up! Your character, picked at random: $name.';
  }

  @override
  String get noticeMyTimeoutAnswering => 'No answer in time! You lose a life.';

  @override
  String get noticeMyTimeoutPlaying =>
      'Time’s up! You lose a life and your turn.';

  @override
  String get noticeOpponentTimedOut =>
      'Your opponent ran out of time and loses a life.';

  @override
  String get noticeTooManyConnections =>
      'Too many connections from your network. Try again in a moment.';

  @override
  String get noticeServerFull =>
      'The server is full right now. Try again in a moment.';

  @override
  String get noticeMyWrongGuess => 'Wrong! You lose a life.';

  @override
  String get noticeOpponentWrongGuess => 'Your opponent guessed wrong!';

  @override
  String noticeOpponentDisconnected(int seconds) {
    return 'Your opponent lost their connection. Waiting up to $seconds s…';
  }

  @override
  String get noticeOpponentReconnected => 'Your opponent is back!';

  @override
  String get noticeOpponentLeftRoom => 'Your opponent left the room.';

  @override
  String get noticeOpponentWantsRematch => 'Your opponent wants a rematch!';

  @override
  String get reactionThumbsUp => 'Thumbs up';

  @override
  String get reactionLaugh => 'Laughing';

  @override
  String get reactionSurprised => 'Surprised';

  @override
  String get reactionAwkward => 'Awkward';

  @override
  String get reactionThinking => 'Thinking';

  @override
  String get reactionShocked => 'Shocked';

  @override
  String get reactionFire => 'On fire';

  @override
  String get reactionClap => 'Well played';

  @override
  String get sendReaction => 'Send a reaction';

  @override
  String get muteReactions => 'Hide your opponent’s reactions';

  @override
  String get unmuteReactions => 'Show your opponent’s reactions';

  @override
  String get leaderboardBody =>
      'Elo rating from quick matches. Private games count in your statistics, not in the leaderboard.';

  @override
  String get myStatsTitle => 'Your statistics';

  @override
  String get statsEmpty => 'Finish a game to start your statistics.';

  @override
  String get statsDisabled => 'Statistics are not available on this server.';

  @override
  String get statScore => 'Rating';

  @override
  String get statRank => 'Rank';

  @override
  String get statWinRate => 'Win rate';

  @override
  String get statGames => 'Games';

  @override
  String get statWins => 'Won';

  @override
  String get statBestStreak => 'Best streak';

  @override
  String streakLine(int count) {
    return '$count wins in a row!';
  }

  @override
  String gamesToRank(int count) {
    return '$count more quick match(es) to appear on the leaderboard.';
  }

  @override
  String get topPlayers => 'Top players';

  @override
  String get leaderboardUnavailable => 'Leaderboard unavailable right now.';

  @override
  String leaderboardEmpty(int count) {
    return 'Nobody is ranked yet. Play $count quick matches to be the first name here!';
  }

  @override
  String meSuffix(String name) {
    return '$name (you)';
  }

  @override
  String rankedGames(int count) {
    return '$count games';
  }

  @override
  String get shopTitle => 'Shop';

  @override
  String shardsBalance(int count) {
    return '$count Shards';
  }

  @override
  String get noAdsTitle => 'No ads';

  @override
  String get noAdsBody =>
      'Removes interstitials and banners forever. Rewarded videos stay available if you want them.';

  @override
  String get noAdsOwned => 'Active — thanks for your support!';

  @override
  String get starterPackTitle => 'Starter pack';

  @override
  String get starterPackBody =>
      '500 Shards + “Aube” card back + “Recrue” frame. Can only be bought once.';

  @override
  String get shardPacksTitle => 'Shard packs';

  @override
  String shardPackBonus(int count) {
    return '$count Shards';
  }

  @override
  String get freeShardsTitle => 'Free Shards';

  @override
  String freeShardsBody(int count) {
    return 'Watch a short video to earn $count Shards.';
  }

  @override
  String get watchVideo => '▶ Watch the video';

  @override
  String get restorePurchases => 'Restore my purchases';

  @override
  String get restoreDone => 'Purchases restored.';

  @override
  String get restoreFailed => 'Purchases can’t be restored right now.';

  @override
  String get purchaseSuccess => 'Thank you! Purchase confirmed.';

  @override
  String get purchasePending => 'Purchase being confirmed…';

  @override
  String get purchaseFailed => 'The purchase did not go through.';

  @override
  String get purchaseUnavailable => 'The shop is not available right now.';

  @override
  String get buy => 'Buy';

  @override
  String get owned => 'Owned';

  @override
  String get shopFooter =>
      'Prices include tax. Shards are only for cosmetics, can’t be traded and give no advantage against a human. No loot boxes: you always know what you’re buying.';

  @override
  String get shopDemoNotice => 'Demo shop: no real payment.';

  @override
  String get privacyOptions => 'Privacy options';

  @override
  String shardsCredited(int count) {
    return '+$count Shards!';
  }

  @override
  String get chestTitle => 'Daily chest';

  @override
  String get chestBody =>
      'Come back every day: the streak grows until day 7 (100 Shards). Missing a day resets it.';

  @override
  String get chestOpen => 'Open the chest';

  @override
  String get chestAlreadyOpened => 'Already opened today. Come back tomorrow!';

  @override
  String chestReward(int count, int day) {
    return '+$count Shards (day $day of the streak)';
  }

  @override
  String get chestBonus => '▶ Open a 2nd chest';

  @override
  String chestStreakDay(int day) {
    return 'Day $day';
  }

  @override
  String get trackingTitle => 'More relevant ads?';

  @override
  String get trackingBody =>
      'AnimeWho is free thanks to ads. On the next screen, iOS will ask if the app may use your advertising identifier. You can refuse: the game stays exactly the same.';

  @override
  String get upsellTitle => 'Tired of ads?';

  @override
  String upsellBody(String price) {
    return 'Remove them forever for $price.';
  }

  @override
  String get upsellCta => 'See the offer';

  @override
  String eliminatedSemantics(String name) {
    return '$name, ruled out';
  }

  @override
  String characterSemantics(String name, String universe) {
    return '$name ($universe)';
  }

  @override
  String get playerOptions => 'Player options';

  @override
  String get reportPlayer => 'Report';

  @override
  String get blockPlayer => 'Block this player';

  @override
  String reportTitle(String name) {
    return 'Report $name';
  }

  @override
  String get reportBody =>
      'The report is sent to the moderation team with this player’s free questions.';

  @override
  String get reasonInsult => 'Insults';

  @override
  String get reasonSexual => 'Sexual content';

  @override
  String get reasonHate => 'Hate or discrimination';

  @override
  String get reasonSpam => 'Spam';

  @override
  String get reasonCheating => 'Cheating';

  @override
  String get reasonOther => 'Other';

  @override
  String get reportSend => 'Send the report';

  @override
  String blockTitle(String name) {
    return 'Block $name?';
  }

  @override
  String get blockBody =>
      'You will never be matched together in quick matches again, and this player won’t be able to join your private games.';

  @override
  String get noticeReportSent => 'Thanks, your report has been sent.';

  @override
  String get noticeReportLimit =>
      'You have reached the report limit for this session.';

  @override
  String noticePlayerBlocked(String name) {
    return '$name is blocked.';
  }

  @override
  String get settingsTitle => 'Settings';

  @override
  String get verifiedOnlyTitle => 'Verified questions only';

  @override
  String get verifiedOnlyBody =>
      'Refuse free questions typed by your opponents.';

  @override
  String get blockedPlayersTitle => 'Blocked players';

  @override
  String get noBlockedPlayers => 'No blocked players.';

  @override
  String get unblock => 'Unblock';

  @override
  String get appOutdatedTitle => 'Update required';

  @override
  String get appOutdatedFallback =>
      'This version of AnimeWho is no longer supported. Update the app to keep playing.';

  @override
  String get deleteAccount => 'Delete my account';

  @override
  String get deleteAccountTitle => 'Delete your account?';

  @override
  String get deleteAccountBody =>
      'Your Shards, your entitlements (No ads…), your cosmetics and your statistics will be erased for good. Past purchases are not refunded.';

  @override
  String get deleteAccountConfirm => 'Delete for good';

  @override
  String get accountDeleted => 'Account deleted.';

  @override
  String get accountDeleteFailed => 'Deletion failed. Try again later.';

  @override
  String get cosmeticsTitle => 'Cosmetics';

  @override
  String itemPrice(int count) {
    return '$count Shards';
  }

  @override
  String get equipLabel => 'Equip';

  @override
  String get equippedLabel => 'Equipped';

  @override
  String get notForSale => 'Exclusive';

  @override
  String get buyItemFailed => 'Purchase failed (not enough Shards?).';

  @override
  String get rewardPending =>
      'Reward being confirmed: it will reach your balance soon.';

  @override
  String get chestFailed =>
      'The chest can’t be opened: check your connection and try again.';

  @override
  String get draw => 'Draw!';

  @override
  String get drawSubtitle =>
      'You both found it! Same lives, almost the same time.';

  @override
  String get tiebreakLivesWin => 'You both found it! You lost fewer lives.';

  @override
  String get tiebreakLivesLoss =>
      'You both found it! Your opponent lost fewer lives.';

  @override
  String get tiebreakTimeWin => 'You both found it! You were faster.';

  @override
  String get tiebreakTimeLoss => 'You both found it! Your opponent was faster.';

  @override
  String turnTimes(int mine, int theirs) {
    return 'Your time: $mine s · Opponent: $theirs s';
  }

  @override
  String get lastChanceMine => 'Last chance: guess!';

  @override
  String get lastChanceOpponent => 'Your opponent’s last chance';

  @override
  String get noticeLastChanceMine =>
      'Your opponent found your character! Last chance: guess theirs.';

  @override
  String get noticeLastChanceOpponent =>
      'Good guess! Your opponent gets one last chance.';

  @override
  String noticeHintGranted(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Hint: $count characters ruled out!',
      one: 'Hint: $count character ruled out!',
    );
    return '$_temp0';
  }

  @override
  String get noticeExtraLifeGranted => 'One more life: keep going!';

  @override
  String boardRemaining(int left, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      left,
      locale: localeName,
      other: '$left possible out of $total',
      one: '$left possible out of $total',
    );
    return '$_temp0 · tap a card to rule it out';
  }

  @override
  String get hintTitle => 'Hint';

  @override
  String get hintBody =>
      'Watch a short video: 3 characters that are not the right one will be ruled out. The clock stops during the video.';

  @override
  String get botRewardFailed => 'The reward could not be confirmed.';

  @override
  String get extraLifeTitle => 'No lives left!';

  @override
  String get extraLifeBody =>
      'Watch a short video to earn a life and keep playing.';

  @override
  String get extraLifeContinue => '▶ Continue with one life';

  @override
  String get extraLifeDecline => 'End the game';

  @override
  String get cancelledTitle => 'Game cancelled';

  @override
  String get cancelledSubtitle =>
      'Your opponent left before it began: nothing is counted.';

  @override
  String get logFound => 'Found!';

  @override
  String eliminateCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Rule out $count characters',
      one: 'Rule out 1 character',
    );
    return '$_temp0';
  }

  @override
  String opponentAsked(String question, String answer) {
    return 'Your opponent asked: “$question” $answer';
  }

  @override
  String get characterSheetHint => 'See their sheet';

  @override
  String get ageTitle => 'Your date of birth';

  @override
  String get ageBody => 'Enter the month and year. This stays on your device.';

  @override
  String get ageMonth => 'Month';

  @override
  String get ageYear => 'Year';

  @override
  String get ageRefusedTitle => 'AnimeWho is not available for you';

  @override
  String get ageRefusedBody =>
      'You can’t use this app for now. No information was sent.';

  @override
  String get shareInvite => 'Share the invitation';

  @override
  String shareInviteText(String code) {
    return 'Come and challenge me on AnimeWho! Game code: $code';
  }

  @override
  String get updateApp => 'Update';

  @override
  String get updateFailed =>
      'The store can’t be opened. Search for “AnimeWho” in your store app.';

  @override
  String get connecting => 'Connecting to the server…';

  @override
  String get connectionRefused =>
      'The server is busy: trying again automatically…';

  @override
  String get idleTitle => 'Still there?';

  @override
  String get idleBody =>
      'The connection was paused after a while without activity.';

  @override
  String get closedTitle => 'Connection closed';

  @override
  String get closedBody => 'The server closed the connection.';

  @override
  String get reconnect => 'Reconnect';
}
