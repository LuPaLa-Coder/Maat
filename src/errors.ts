export class MaatError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 2) {
    super(message);
    this.name = "MaatError";
    this.exitCode = exitCode;
  }
}
