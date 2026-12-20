/** Connection risk state for hysteresis alerts */
export type ConnectionState = "SAFE" | "WATCH" | "AT_RISK" | "MISSED";

/** Deterministic synthetic replay scenarios */
export type ReplayScenario = "fog_buildup" | "recovery" | "cancellation";

export type TravellerProfile = {
  heavyLuggage: boolean;
  elderlyOrKids: boolean;
};

export type LegPlan = {
  trainNo: string;
  trainName?: string;
  fromStation: string;
  toStation: string;
  scheduledDepartureMinutes: number; // minutes from journey-date midnight; >=1440 means a later day
  scheduledArrivalMinutes: number;
  platform?: string;
};

export type StationTransferProfile = {
  code: string;
  name: string;
  baseTransferMinutes: number;
  worstCaseTransferMinutes: number;
};

/** Live or replay snapshot for one train run */
export type TrainRunSnapshot = {
  trainNo: string;
  delayMinutes: number;
  reportAgeMinutes: number;
  lastUpdateIso?: string;
  platform?: string;
  cancelled?: boolean;
};

export type RiskInput = {
  leg1: LegPlan;
  leg2: LegPlan;
  leg1Status: TrainRunSnapshot;
  leg2Status: TrainRunSnapshot;
  transfer: StationTransferProfile;
  traveller: TravellerProfile;
  scheduledGapMinutes: number; // leg1 sched arr -> leg2 sched dep at transfer
  transferMinutesOverride?: number;
};

export type RiskResult = {
  expectedBufferMinutes: number;
  worstCaseBufferMinutes: number;
  bestCaseBufferMinutes: number;
  transferMinutesUsed: number;
  uncertaintyMinutes: number;
  leg1ArrivalWindow: { earliest: number; latest: number };
  leg2DepartureWindow: { earliest: number; latest: number };
};

export type AlertPolicyInput = {
  previousState: ConnectionState;
  consecutiveAtRisk: number;
  consecutiveWatch: number;
  activeAlert?: boolean;
  risk: RiskResult;
  leg1Status: TrainRunSnapshot;
  leg2Status: TrainRunSnapshot;
};

export type AlertDecision = {
  state: ConnectionState;
  shouldNotify: boolean;
  reason: string;
  consecutiveAtRisk: number;
  consecutiveWatch: number;
  activeAlert: boolean;
};

export type AlternativeTrain = {
  trainNo: string;
  trainName: string;
  departureMinutes: number;
  arrivalAtDestinationMinutes: number;
  transferMarginMinutes: number;
};