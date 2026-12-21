export type JobSource =
  | "LinkedIn"
  | "Facebook"
  | "BDJobs"
  | "BDJobsLive"
  | "CompanyRadar"
  | (string & {});

export interface ScrapedJob {
  title: string;
  company: string | null;
  description: string;
  url: string;
  source: JobSource;
  location?: string | null;
  postedAt?: Date | null;
}
