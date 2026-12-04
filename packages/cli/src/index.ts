#!/usr/bin/env bun
import { Command } from "commander";
import { doctorCommand } from "./commands/doctor";
import { reviewCommand } from "./commands/review";

const program = new Command();
program
  .name("greengate")
  .description("Local-first code review with the subscription you already pay for")
  .version("0.0.0");

program.addCommand(doctorCommand);
program.addCommand(reviewCommand);

program.parse();
