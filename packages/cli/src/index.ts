#!/usr/bin/env bun
import { Command } from "commander";
import { doctorCommand } from "./commands/doctor";
import { initCommand } from "./commands/init";
import { reviewCommand } from "./commands/review";
import { runsCommand } from "./commands/runs";

const program = new Command();
program
  .name("greengate")
  .description("Local-first code review with the subscription you already pay for")
  .version("0.1.0");

program.addCommand(doctorCommand);
program.addCommand(initCommand);
program.addCommand(reviewCommand);
program.addCommand(runsCommand);

program.parse();
