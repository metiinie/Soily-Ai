import type {
  ActivityType,
  AdviceFeedback,
  ChannelKind,
  ChannelLink,
  ChannelLinkStatus,
  ChannelLog,
  ChannelSession,
  ConsentAuditAction,
  ConsentAuditLog,
  ConsentGrant,
  ConsentScope,
  Farmer,
  FeedbackScreen,
  HarvestRecord,
  Language,
  Organization,
  OrganizationMember,
  OrgMemberRole,
  OrgType,
  PhotoCues,
  Plot,
  PlotEvent,
  PlotGeometry,
  PlotIndicator,
  PlotMedia,
  PlotMessage,
  PredictionLog,
  Role,
  Season,
  SeasonActivity,
  SeasonPlan,
  SoilCalibration,
  SoilSnapshot,
  WatchAlertType,
} from "../types";

export interface DataRepository {
  listFarmers(ownerId: string): Promise<Farmer[]>;
  createFarmer(
    ownerId: string,
    input: {
      name: string;
      village_or_woreda: string;
      consent_at: string;
      consent_version?: string;
      consent_purpose?: string;
      consent_actor?: string;
      org_id?: string | null;
      org_consent_at?: string | null;
      org_consent_version?: string | null;
      org_consent_purpose?: string | null;
      org_consent_actor?: string | null;
    }
  ): Promise<Farmer>;
  updateFarmer(
    ownerId: string,
    farmerId: string,
    input: { name?: string; village_or_woreda?: string }
  ): Promise<Farmer | null>;
  deleteFarmer(ownerId: string, farmerId: string): Promise<boolean>;

  listPlots(ownerId: string): Promise<Plot[]>;
  getPlot(ownerId: string, plotId: string): Promise<Plot | null>;
  createPlot(
    ownerId: string,
    input: {
      farmer_id: string;
      name: string;
      geometry: PlotGeometry;
      area_ha: number;
      last_crop: string;
      inputs_used: string;
      problems: string;
      org_id?: string | null;
    }
  ): Promise<Plot>;
  updatePlot(
    ownerId: string,
    plotId: string,
    input: {
      name?: string;
      geometry?: PlotGeometry;
      area_ha?: number;
      last_crop?: string;
      inputs_used?: string;
      problems?: string;
      needs_visit?: boolean;
      needs_visit_note?: string | null;
      needs_visit_at?: string | null;
      muted_alert_types?: WatchAlertType[];
      org_id?: string | null;
    }
  ): Promise<Plot | null>;

  addPlotMedia(
    ownerId: string,
    input: {
      plot_id: string;
      kind: "soil_photo" | "voice_answer";
      question_key?: string;
      storage_path: string;
      transcript?: string;
    }
  ): Promise<PlotMedia>;
  listPlotMedia(ownerId: string, plotId: string): Promise<PlotMedia[]>;
  savePrivateFile(
    ownerId: string,
    filename: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string>;
  readPrivateFile(
    ownerId: string,
    storagePath: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null>;

  getLatestSnapshot(ownerId: string, plotId: string): Promise<SoilSnapshot | null>;
  saveSnapshot(
    ownerId: string,
    input: {
      plot_id: string;
      source: string;
      depth: string;
      properties: SoilSnapshot["properties"];
      photo_cues: PhotoCues | null;
    }
  ): Promise<SoilSnapshot>;
  updateSnapshotPhotoCues(
    ownerId: string,
    plotId: string,
    cues: PhotoCues
  ): Promise<SoilSnapshot | null>;

  getLatestPlan(ownerId: string, plotId: string): Promise<SeasonPlan | null>;
  listPlans(ownerId: string, plotId: string): Promise<SeasonPlan[]>;
  savePlan(
    ownerId: string,
    input: Omit<SeasonPlan, "id" | "owner_id" | "created_at">
  ): Promise<SeasonPlan>;

  listMessages(ownerId: string, plotId: string): Promise<PlotMessage[]>;
  addMessage(
    ownerId: string,
    input: {
      plot_id: string;
      role: "user" | "assistant";
      text: string;
      language: Language;
      audio_path?: string | null;
    }
  ): Promise<PlotMessage>;

  listHarvests(ownerId: string, plotId: string): Promise<HarvestRecord[]>;
  addHarvest(
    ownerId: string,
    input: {
      plot_id: string;
      season: Season;
      year: number;
      crop: string;
      yield_quintal: number;
      total_cost_etb: number;
      price_etb_per_quintal: number;
      estimated_yield_quintal: number | null;
    }
  ): Promise<HarvestRecord>;

  listPlotEvents(ownerId: string, plotId: string): Promise<PlotEvent[]>;
  addPlotEvent(
    ownerId: string,
    input: {
      plot_id: string;
      event_type: string;
      title: string;
      message: string;
      source?: string;
      payload?: Record<string, unknown>;
    }
  ): Promise<PlotEvent>;

  listFeedback(ownerId: string, plotId: string): Promise<AdviceFeedback[]>;
  addFeedback(
    ownerId: string,
    input: {
      plot_id: string;
      screen: FeedbackScreen;
      helpful: boolean | null;
      problem_report: string | null;
      language: Language;
      plan_id?: string | null;
      message_id?: string | null;
    }
  ): Promise<AdviceFeedback>;

  listActivities(ownerId: string, plotId: string): Promise<SeasonActivity[]>;
  addActivity(
    ownerId: string,
    input: {
      plot_id: string;
      season: Season;
      year: number;
      crop: string;
      planting_date: string | null;
      activity_type: ActivityType;
      input_type: string;
      amount: string;
      activity_date: string;
      notes: string;
      voice_path?: string | null;
    }
  ): Promise<SeasonActivity>;

  listIndicators(ownerId: string, plotId: string): Promise<PlotIndicator[]>;
  upsertIndicator(
    ownerId: string,
    input: Omit<PlotIndicator, "id" | "owner_id" | "created_at">
  ): Promise<PlotIndicator>;

  listChannelLinks(ownerId: string, plotId?: string): Promise<ChannelLink[]>;
  createOrUpdateChannelLink(
    ownerId: string,
    input: {
      farmer_id: string;
      plot_id: string;
      channel: ChannelKind;
      phone_e164: string;
      external_user_id: string | null;
      language: Language;
      status: ChannelLinkStatus;
    }
  ): Promise<ChannelLink>;
  updateChannelLinkStatus(
    ownerId: string,
    linkId: string,
    status: ChannelLinkStatus,
    externalUserId?: string | null
  ): Promise<ChannelLink | null>;
  findChannelLinkByEndpoint(
    channel: ChannelKind,
    phoneOrExternalId: string
  ): Promise<ChannelLink | null>;

  getChannelSession(ownerId: string, channelLinkId: string): Promise<ChannelSession | null>;
  saveChannelSession(
    ownerId: string,
    input: Omit<ChannelSession, "id" | "owner_id" | "updated_at">
  ): Promise<ChannelSession>;

  addChannelLog(
    ownerId: string,
    input: Omit<ChannelLog, "id" | "owner_id" | "created_at">
  ): Promise<ChannelLog>;
  listChannelLogs(ownerId: string, limit?: number): Promise<ChannelLog[]>;

  listOrganizations(userId: string): Promise<Array<Organization & { my_role: OrgMemberRole }>>;
  createOrganization(
    userId: string,
    input: { name: string; org_type: OrgType; region_or_woreda: string }
  ): Promise<Organization>;
  getOrgMembership(userId: string, orgId: string): Promise<OrganizationMember | null>;
  listOrgMembers(userId: string, orgId: string): Promise<OrganizationMember[]>;
  addOrgMemberByEmail(
    adminUserId: string,
    orgId: string,
    email: string,
    role: OrgMemberRole
  ): Promise<OrganizationMember>;
  getOrgScopedData(
    userId: string,
    orgId: string
  ): Promise<{
    organization: Organization;
    myRole: OrgMemberRole;
    plots: Plot[];
    harvests: HarvestRecord[];
    farmers: Farmer[];
  } | null>;
  getFarmerScopedData(
    userId: string,
    farmerId: string
  ): Promise<{
    farmer: Farmer;
    plots: Plot[];
    harvests: HarvestRecord[];
  } | null>;

  listPredictionLogs(ownerId: string, plotId: string): Promise<PredictionLog[]>;
  addPredictionLog(
    ownerId: string,
    input: Omit<PredictionLog, "id" | "owner_id" | "created_at">
  ): Promise<PredictionLog>;
  linkPredictionToHarvest(
    ownerId: string,
    plotId: string,
    season: Season,
    year: number,
    harvestId: string,
    actualYieldQ: number
  ): Promise<void>;

  listSoilCalibrations(ownerId: string, plotId: string): Promise<SoilCalibration[]>;
  addSoilCalibration(
    ownerId: string,
    input: Omit<SoilCalibration, "id" | "owner_id" | "created_at">
  ): Promise<SoilCalibration>;

  listLearningDataset(ownerId: string): Promise<{
    plots: Plot[];
    harvests: HarvestRecord[];
    snapshots: SoilSnapshot[];
    indicators: PlotIndicator[];
    activities: SeasonActivity[];
    calibrations: SoilCalibration[];
  }>;

  // Phase 6: Consent Center, Partner Sharing & Audit Log
  listConsentGrants(ownerId: string, farmerId?: string): Promise<ConsentGrant[]>;
  createConsentGrant(
    ownerId: string,
    input: {
      farmer_id: string;
      partner_email: string;
      partner_name: string;
      partner_kind: ConsentGrant["partner_kind"];
      scopes: ConsentScope[];
      consent_language: Language;
      consent_text: string;
      consent_version?: string;
      consent_purpose?: string;
      consent_actor?: string;
      expires_at: string;
    }
  ): Promise<ConsentGrant>;
  revokeConsentGrant(ownerId: string, grantId: string): Promise<ConsentGrant | null>;
  getConsentGrantPublicById(grantId: string): Promise<{
    grant: ConsentGrant;
    farmer: Farmer;
    plots: Plot[];
    harvests: HarvestRecord[];
    activities: SeasonActivity[];
  } | null>;
  listConsentAuditLogs(ownerId: string, grantId?: string): Promise<ConsentAuditLog[]>;
  addConsentAuditLog(input: {
    owner_id: string;
    grant_id: string;
    farmer_id: string;
    actor_id: string | null;
    actor_email: string;
    action: ConsentAuditAction;
    scopes_accessed: ConsentScope[];
    channel: string;
    note?: string;
  }): Promise<ConsentAuditLog>;
  listPartnerGrantedData(
    partnerUserId: string,
    partnerEmail: string
  ): Promise<
    Array<{
      grant: ConsentGrant;
      farmer: Farmer;
      plots: Plot[];
      harvests: HarvestRecord[];
      activities: SeasonActivity[];
    }>
  >;

  updateProfileLanguage(userId: string, language: Language): Promise<void>;
  updateUserRole?(userId: string, role: Role): Promise<void>;

  createPlotAtomic(
    ownerId: string,
    input: {
      idempotency_key?: string;
      farmer_id?: string;
      new_farmer?: {
        name: string;
        village_or_woreda: string;
        consent_at: string;
        consent_version?: string;
        consent_purpose?: string;
        consent_actor?: string;
        org_id?: string | null;
        org_consent_at?: string | null;
        org_consent_version?: string | null;
        org_consent_purpose?: string | null;
        org_consent_actor?: string | null;
      };
      name: string;
      geometry: PlotGeometry;
      area_ha: number;
      last_crop: string;
      inputs_used: string;
      problems: string;
      photo_storage_path?: string;
      voice_answers?: Array<{
        question_key: "last_crop" | "inputs_used" | "problems";
        storage_path?: string;
        transcript?: string;
      }>;
    }
  ): Promise<{ plot: Plot; deduplicated: boolean }>;

  addHarvestAtomic(
    ownerId: string,
    input: {
      idempotency_key?: string;
      plot_id: string;
      season: Season;
      year: number;
      crop: string;
      yield_quintal: number;
      total_cost_etb: number;
      price_etb_per_quintal: number;
      estimated_yield_quintal: number | null;
    }
  ): Promise<{ harvest: HarvestRecord; deduplicated: boolean }>;

  tryClaimWebhookEvent(channel: ChannelKind, eventId: string): Promise<boolean>;
  findIdempotentResource(ownerId: string, scope: string, key: string): Promise<string | null>;
  saveIdempotentResource(
    ownerId: string,
    scope: string,
    key: string,
    resourceId: string
  ): Promise<void>;
  auditNullOrgPlots(): Promise<{
    total_plots: number;
    null_org_plots: number;
    unconsented_farmer_plots: number;
    sample_null_plot_ids: string[];
  }>;
}

