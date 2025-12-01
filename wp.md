The Living Chainworld

A Verifiable AI-Directed On-Chain RPG Universe with Attention-Driven Dynamics

⸻

Abstract

The Living Chainworld is an on-chain RPG universe where heroes are tokenized assets, the world evolves through epochs, and all physical outcomes are enforced by deterministic smart contracts.
Narrative content and event structure are produced by an AI storyteller, while balance, attention management, and global fairness are regulated by an RL director.
The world is powered not by inflationary rewards, but by attention, measured through weighted commitments from real users.

A global resource called mana — the world’s capacity to produce favorable outcomes — is allocated by an RL policy each epoch to maximize engagement while maintaining systemic stability.
Artifacts (items) are scarce and governed by strict on-chain budgets per epoch.
Address quality scores suppress bot farming and ensure that only human-like behavior produces meaningful influence on world dynamics.

⸻

1. Core Entities

1.1 Heroes

Each hero is an on-chain NFT with:
	•	static attributes (ATK, DEF, SPD, HP base),
	•	mutable progression variables,
	•	narrative state,
	•	bonding curve token with market value.

1.2 Players / Addresses

Each address a has:
	•	ownership of heroes,
	•	commitment history,
	•	AddressScore A(a)\in[0,1] representing likelihood of being a real human actor.

1.3 Commit Function

A commitment score defines how much attention a player allocates to a hero.

C(a,h) = w_1 \cdot \text{token\_holdings}(a,h) +
w_2 \cdot \text{actions}(a,h) +
w_3 \cdot \text{social\_resonance}(a,h)

This is an extensible weighted sum of measurable signals.

1.4 Attention

Attention to a hero is the sum of commitments weighted by address quality:

Attention(h) = \sum_{a} C(a,h)\cdot A(a)

Global attention is:

Attention_{world} = \sum_h Attention(h)

⸻

2. Time Model: Epochs

The world progresses in discrete epochs of fixed real duration (e.g. 1 hour).
Each epoch t executes the following cycle:
	1.	Collect on-chain and off-chain signals.
	2.	Compute attention for all heroes.
	3.	Compute artifact and mana budgets.
	4.	RL director allocates mana across heroes.
	5.	Story generation and event scheduling.
	6.	Player actions accumulate until next epoch.

During an epoch, heroes may participate in events, battles, movement, and random encounters.
Outcomes depend strictly on deterministic logic + bounded influence of mana.

⸻

3. Scarcity Layer: Artifacts

Artifacts (items) represent scarce physical resources.

3.1 Epoch Budgets

Each epoch t defines:
	•	Maximum number of artifacts:

ArtifactsMax_t = B_A + \alpha_A \cdot f(Attention_{world})
	•	Maximum rarity budget:

RarityBudget_t = B_R + \alpha_R \cdot g(Attention_{world})

Where f, g are sublinear functions (e.g. \sqrt{} or \log).

3.2 Artifact Costs

Each potential item has a rarity cost:

Tier	Cost
Common	1
Uncommon	2
Rare	5
Legendary	20
Mythic	35

3.3 Creation Constraint

When the AI storyteller proposes an artifact:
	1.	A commit hash is submitted:
C = H(type, rarity, salt)
	2.	On reveal:
	•	If rarity <= RarityBudget_t
	•	And artifact_count < ArtifactsMax_t
	•	And hero-specific caps not exceeded
then artifact is minted.

Otherwise, the creation is rejected.

3.4 Conservation

Destroying, losing, consuming, or sacrificing artifacts returns rarity points and artifact slots to the global pool.

⸻

4. Mana: The World’s Favorable Influence

Mana is the world’s soft ability to influence outcomes without breaking deterministic physics.

4.1 Mana Budget

Mana_t = Mana_{base}
+ \alpha \cdot Attention_{world,t-1}
+ \beta \cdot Attention_{offchain,t-1}

Subject to a global cap:

Mana_t \le Mana_{max}

4.2 Allocation by RL Director

Let m_h be mana allocated to hero h for epoch t:

\sum_h m_h \le Mana_t

The RL director outputs the distribution \{m_h\} and global modifiers G_t by optimizing reward:

R_t =
\Delta Attention_t
- \lambda_1 \cdot Imbalance_t
- \lambda_2 \cdot GambleStyle_t
- \lambda_3 \cdot BotEnergyWaste_t

Where:
	•	Imbalance_t measures concentration of power/wealth,
	•	GambleStyle_t penalizes excessive RNG-like variance,
	•	BotEnergyWaste_t penalizes mana deployment toward low-AddressScore clusters.

The RL director commits to the action via:

commit = H(\{m_h\}, G_t, salt)

Then later reveals.

⸻

5. Mechanics Layer: How Mana Affects Outcomes

Mana does not change deterministic physics.
Instead, it shifts stochastic weights within strict caps.

5.1 Battle Outcomes

Let O be a set of permissible micro-outcomes in a battle step:

O = \{o_1, o_2, o_3, ...\}

Each outcome has a base probability:

P_0(o_i)

Mana allows bounded reweighting:

P(o_i) =
\frac{P_0(o_i)\cdot (1+\epsilon_{h,i})}
{\sum_j P_0(o_j)\cdot (1+\epsilon_{h,j})}

Where:
	•	\epsilon_{h,i} \in [-\epsilon_{max}, \epsilon_{max}]
	•	\epsilon_{max} is small (e.g. 0.03)
	•	Total mana consumed per reweighting step:
\Delta m_{battle} = k_b \cdot \sum_i |\epsilon_{h,i}|

Mana cannot flip losing fights; it only slightly biases within allowable micro-outcomes.

5.2 Loot Tables

Base table:
	•	P_0(\text{nothing})
	•	P_0(\text{common})
	•	P_0(\text{uncommon})
	•	P_0(\text{rare})

With mana, the reweighting is:

P = Normalize(P_0 \cdot (1 + \epsilon_h))

Consumption:

\Delta m_{loot} = k_l \cdot |\epsilon_h|

Rarity constraints still enforced via artifact budgets.

5.3 Story Events

Every event has multiple branches:

Branches = \{b_1, b_2, ...\}

Mana biases the selection:

P(b_i) = Normalize(P_0(b_i)\cdot(1+\epsilon_{h,i}))

Each choice consumes \Delta m_{story}.

⸻

6. AddressScore: Anti-Bot Weighting

Each player address receives an AddressScore:

A(a)\in[0,1]

Computed from:
	•	transaction diversity,
	•	statistical time patterns,
	•	asset diversity,
	•	behavioral entropy,
	•	cross-wallet correlation detection,
	•	history of interactions.

AddressScore influences:
	•	attention weighting,
	•	mana allocation indirectly (via RL reward),
	•	artifact distribution eligibility,
	•	event exposure.

Bots produce near-zero effective attention and cannot farm mana or artifacts.

⸻

7. Hero Tokens and Economy

Each hero has a bonding curve token:
	•	supply increases as more players invest,
	•	price reflects market interest in the hero’s unfolding story,
	•	high-attention heroes become economically valuable.

The RL director cannot influence prices; it only moderates world interest signals.

⸻

8. Emergent Loop of the World

The system forms a closed, verifiable feedback loop:

Attention \rightarrow Mana \rightarrow Events \rightarrow Story \rightarrow Market \rightarrow Attention

Where:
	•	Attention fuels the world,
	•	Mana amplifies dramatic pacing,
	•	Events + Story generate narrative momentum,
	•	Market reflects collective perception,
	•	Market activity produces new attention.

This loop is constrained by strict on-chain scarcity rules and RL-driven fairness pressure.

⸻

9. Security and Verifiability

All physical outcomes — battles, probabilities, artifact minting, mana usage bounds — are enforced by smart contracts.
AI generations and RL allocations operate through commit–reveal, ensuring:
	•	no retroactive manipulation,
	•	no outcome steering beyond allowed epsilon-bounds,
	•	full reproducibility from on-chain randomness + disclosed parameters.

⸻

10. Conclusion

The Living Chainworld establishes a new paradigm of AI-driven, attention-powered on-chain game worlds.
Its core innovation lies in combining:
	•	verifiable scarcity,
	•	attention-weighted mana distribution,
	•	anti-bot address weighting,
	•	RL-based global balancing,
	•	AI narrative generation,
	•	hero-tokenized markets.

The result is a persistent universe that evolves as its players watch, invest, explore, and interact — a world whose physics are immutable, whose stories are emergent, and whose energy is attention itself.
