import { cronJobs } from "convex/server";

import { api } from "./_generated/api";

const crons = cronJobs();

crons.interval("poll theo uploads", { hours: 1 }, api.theoWorkflow.pollTheoChannel, {});

export default crons;
