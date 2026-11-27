import { ExecutionActionError } from '../ContentScriptBridge';
import { VariableManager } from './VariableManager';

/**
 * Strictly sandboxed recursive-descent expression parser and evaluator.
 * Supports:
 * - Literals: numbers, single/double-quoted strings, true, false, null
 * - Variable/path lookups: counter, user.age, items[0].price, {{counter}}
 * - Arithmetic operators: + - * / %
 * - Comparison operators: == != === !== > < >= <=
 * - Logical operators: && || !
 * - Parentheses: ( )
 *
 * Zero use of eval(), new Function(), or arbitrary JavaScript execution.
 */

const MAX_EXPRESSION_LENGTH = 2000;
const MAX_AST_DEPTH = 24;

type TokenType =
  | 'number'
  | 'string'
  | 'boolean'
  | 'null'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

const MULTI_OPS = ['===', '!==', '==', '!=', '>=', '<=', '&&', '||'];
const SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '>', '<', '!']);

function normalizeTemplateWrappers(expr: string): string {
  // Allow users to write either `counter + 1` or `{{counter}} + 1`
  return expr.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, inner: string) => inner.trim());
}

function tokenize(rawInput: string): Token[] {
  const input = normalizeTemplateWrappers(rawInput);
  if (input.length > MAX_EXPRESSION_LENGTH) {
    throw new ExecutionActionError(
      'INVALID_EXPRESSION',
      `Expression exceeds maximum allowed length (${MAX_EXPRESSION_LENGTH} characters).`
    );
  }

  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Parentheses
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      i++;
      continue;
    }

    // String literals ('...' or "...")
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let strVal = '';
      let closed = false;
      while (i < len) {
        const c = input[i];
        if (c === '\\' && i + 1 < len) {
          const next = input[i + 1];
          if (next === 'n') strVal += '\n';
          else if (next === 't') strVal += '\t';
          else strVal += next;
          i += 2;
          continue;
        }
        if (c === quote) {
          closed = true;
          i++;
          break;
        }
        strVal += c;
        i++;
      }
      if (!closed) {
        throw new ExecutionActionError('INVALID_EXPRESSION', 'Unterminated string literal in expression.');
      }
      tokens.push({ type: 'string', value: strVal });
      continue;
    }

    // Multi-character operators
    const remaining = input.slice(i);
    const matchedMulti = MULTI_OPS.find((op) => remaining.startsWith(op));
    if (matchedMulti) {
      tokens.push({ type: 'op', value: matchedMulti });
      i += matchedMulti.length;
      continue;
    }

    // Single-character operators
    if (SINGLE_OPS.has(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(input[i + 1]))) {
      let end = i;
      let dotCount = 0;
      while (end < len && (/[0-9]/.test(input[end]) || input[end] === '.')) {
        if (input[end] === '.') {
          dotCount++;
          if (dotCount > 1) {
            throw new ExecutionActionError('INVALID_EXPRESSION', 'Invalid numeric literal in expression.');
          }
        }
        end++;
      }
      tokens.push({ type: 'number', value: input.slice(i, end) });
      i = end;
      continue;
    }

    // Identifiers & dot/bracket paths (e.g., user.age, items[0].price)
    if (/[A-Za-z_]/.test(ch)) {
      let end = i;
      let bracketDepth = 0;
      while (end < len) {
        const c = input[end];
        if (c === '[') {
          bracketDepth++;
          end++;
        } else if (c === ']') {
          if (bracketDepth === 0) break;
          bracketDepth--;
          end++;
        } else if (bracketDepth > 0) {
          end++;
        } else if (/[A-Za-z0-9_.]/.test(c)) {
          end++;
        } else {
          break;
        }
      }
      if (bracketDepth !== 0) {
        throw new ExecutionActionError('INVALID_EXPRESSION', 'Unclosed bracket in variable path.');
      }

      const word = input.slice(i, end);
      if (word === 'true' || word === 'false') {
        tokens.push({ type: 'boolean', value: word });
      } else if (word === 'null') {
        tokens.push({ type: 'null', value: 'null' });
      } else {
        tokens.push({ type: 'ident', value: word });
      }
      i = end;
      continue;
    }

    throw new ExecutionActionError(
      'INVALID_EXPRESSION',
      `Unexpected character "${ch}" in expression "${rawInput}".`
    );
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

class ExpressionParser {
  private pos = 0;
  private depth = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly variables: VariableManager
  ) {}

  private peek(): Token {
    return this.tokens[this.pos] || { type: 'eof', value: '' };
  }

  private consume(): Token {
    const tok = this.peek();
    this.pos++;
    return tok;
  }

  private enterDepth(): void {
    this.depth++;
    if (this.depth > MAX_AST_DEPTH) {
      throw new ExecutionActionError(
        'INVALID_EXPRESSION',
        `Expression nesting exceeds maximum depth (${MAX_AST_DEPTH}).`
      );
    }
  }

  private exitDepth(): void {
    this.depth = Math.max(0, this.depth - 1);
  }

  parse(): unknown {
    if (this.peek().type === 'eof') {
      throw new ExecutionActionError('INVALID_EXPRESSION', 'Expression cannot be empty.');
    }
    const val = this.parseOr();
    if (this.peek().type !== 'eof') {
      throw new ExecutionActionError(
        'INVALID_EXPRESSION',
        `Unexpected token "${this.peek().value}" in expression.`
      );
    }
    return val;
  }

  private parseOr(): unknown {
    let left = this.parseAnd();
    while (this.peek().type === 'op' && this.peek().value === '||') {
      this.consume();
      const right = this.parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  private parseAnd(): unknown {
    let left = this.parseEquality();
    while (this.peek().type === 'op' && this.peek().value === '&&') {
      this.consume();
      const right = this.parseEquality();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  private parseEquality(): unknown {
    let left = this.parseComparison();
    while (
      this.peek().type === 'op' &&
      ['==', '!=', '===', '!=='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseComparison();
      switch (op) {
        case '===':
          left = left === right;
          break;
        case '!==':
          left = left !== right;
          break;
        case '==':
          left = left == right;
          break;
        case '!=':
          left = left != right;
          break;
      }
    }
    return left;
  }

  private parseComparison(): unknown {
    let left = this.parseAdditive();
    while (
      this.peek().type === 'op' &&
      ['>', '<', '>=', '<='].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseAdditive();
      const lNum = Number(left);
      const rNum = Number(right);
      const useNumeric =
        typeof left === 'number' ||
        typeof right === 'number' ||
        (!Number.isNaN(lNum) && !Number.isNaN(rNum) && left !== '' && right !== '');

      const a = useNumeric ? lNum : String(left ?? '');
      const b = useNumeric ? rNum : String(right ?? '');

      switch (op) {
        case '>':
          left = a > b;
          break;
        case '<':
          left = a < b;
          break;
        case '>=':
          left = a >= b;
          break;
        case '<=':
          left = a <= b;
          break;
      }
    }
    return left;
  }

  private parseAdditive(): unknown {
    let left = this.parseMultiplicative();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      if (op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          left = `${left ?? ''}${right ?? ''}`;
        } else {
          left = Number(left ?? 0) + Number(right ?? 0);
        }
      } else {
        const lNum = Number(left);
        const rNum = Number(right);
        if (Number.isNaN(lNum) || Number.isNaN(rNum)) {
          throw new ExecutionActionError(
            'INVALID_EXPRESSION',
            `Cannot subtract non-numeric values (${String(left)} - ${String(right)}).`
          );
        }
        left = lNum - rNum;
      }
    }
    return left;
  }

  private parseMultiplicative(): unknown {
    let left = this.parseUnary();
    while (
      this.peek().type === 'op' &&
      ['*', '/', '%'].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      const right = this.parseUnary();
      const lNum = Number(left);
      const rNum = Number(right);
      if (Number.isNaN(lNum) || Number.isNaN(rNum)) {
        throw new ExecutionActionError(
          'INVALID_EXPRESSION',
          `Cannot apply "${op}" to non-numeric operands (${String(left)}, ${String(right)}).`
        );
      }
      if ((op === '/' || op === '%') && rNum === 0) {
        throw new ExecutionActionError('INVALID_EXPRESSION', 'Division or modulo by zero in expression.');
      }
      if (op === '*') left = lNum * rNum;
      else if (op === '/') left = lNum / rNum;
      else left = lNum % rNum;
    }
    return left;
  }

  private parseUnary(): unknown {
    if (
      this.peek().type === 'op' &&
      (this.peek().value === '!' || this.peek().value === '-' || this.peek().value === '+')
    ) {
      const op = this.consume().value;
      this.enterDepth();
      const operand = this.parseUnary();
      this.exitDepth();
      if (op === '!') return !operand;
      const num = Number(operand);
      if (Number.isNaN(num)) {
        throw new ExecutionActionError('INVALID_EXPRESSION', `Unary "${op}" requires a numeric value.`);
      }
      return op === '-' ? -num : +num;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): unknown {
    const tok = this.peek();

    if (tok.type === 'lparen') {
      this.consume();
      this.enterDepth();
      const val = this.parseOr();
      this.exitDepth();
      if (this.peek().type !== 'rparen') {
        throw new ExecutionActionError('INVALID_EXPRESSION', 'Missing closing parenthesis ")" in expression.');
      }
      this.consume();
      return val;
    }

    if (tok.type === 'number') {
      this.consume();
      return Number(tok.value);
    }

    if (tok.type === 'string') {
      this.consume();
      return tok.value;
    }

    if (tok.type === 'boolean') {
      this.consume();
      return tok.value === 'true';
    }

    if (tok.type === 'null') {
      this.consume();
      return null;
    }

    if (tok.type === 'ident') {
      this.consume();
      const resolved = this.variables.resolvePath(tok.value);
      if (!resolved.found) {
        throw new ExecutionActionError(
          'MISSING_VARIABLE',
          `Referenced variable "${tok.value}" is not defined in this execution.`
        );
      }
      return resolved.value;
    }

    throw new ExecutionActionError(
      'INVALID_EXPRESSION',
      `Unexpected token "${tok.value || tok.type}" in expression.`
    );
  }
}

export function evaluateSafeExpression(
  expression: string,
  variables: VariableManager
): unknown {
  if (typeof expression !== 'string' || !expression.trim()) {
    throw new ExecutionActionError('INVALID_EXPRESSION', 'Expression cannot be empty.');
  }
  const tokens = tokenize(expression);
  const parser = new ExpressionParser(tokens, variables);
  return parser.parse();
}

export function validateExpressionSyntax(expression: string): { valid: boolean; error?: string } {
  try {
    const tokens = tokenize(expression);
    // Dry structural parse using a dummy permissive VariableManager check is only syntax-checked via tokens
    if (tokens.length <= 1) {
      return { valid: false, error: 'Expression cannot be empty.' };
    }
    let parenBalance = 0;
    for (const tok of tokens) {
      if (tok.type === 'lparen') parenBalance++;
      if (tok.type === 'rparen') parenBalance--;
      if (parenBalance < 0) {
        return { valid: false, error: 'Unmatched closing parenthesis ")".' };
      }
    }
    if (parenBalance !== 0) {
      return { valid: false, error: 'Unclosed parenthesis "(" in expression.' };
    }
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid expression syntax.',
    };
  }
}
