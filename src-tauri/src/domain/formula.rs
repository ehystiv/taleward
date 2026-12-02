//! Parser and evaluator for the arithmetic formulas of computed stat fields.
use std::collections::{BTreeSet, HashMap};

/// Longest formula, in chars. Bounds the nesting depth so recursion cannot overflow the stack.
pub const MAX_FORMULA_LEN: u32 = 256;

/// Why a formula could not be parsed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FormulaError {
    /// Char offset of the first bad token, or the end of the input.
    Syntax {
        at: u32,
    },
    UnknownFunction {
        name: String,
    },
    WrongArgCount {
        name: String,
    },
    TooLong {
        max: u32,
    },
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Func {
    Floor,
    Ceil,
    Round,
    Abs,
    Min,
    Max,
}

impl Func {
    fn from_name(name: &str) -> Option<Self> {
        Some(match name {
            "floor" => Self::Floor,
            "ceil" => Self::Ceil,
            "round" => Self::Round,
            "abs" => Self::Abs,
            "min" => Self::Min,
            "max" => Self::Max,
            _ => return None,
        })
    }

    fn arg_count_ok(self, n: usize) -> bool {
        match self {
            Self::Min | Self::Max => n >= 1,
            _ => n == 1,
        }
    }

    fn apply(self, args: &[f64]) -> f64 {
        match self {
            Self::Floor => args[0].floor(),
            Self::Ceil => args[0].ceil(),
            Self::Round => args[0].round(),
            Self::Abs => args[0].abs(),
            Self::Min => args.iter().copied().fold(f64::INFINITY, f64::min),
            Self::Max => args.iter().copied().fold(f64::NEG_INFINITY, f64::max),
        }
    }
}

/// A parsed formula.
#[derive(Debug, Clone, PartialEq)]
pub enum Expr {
    Num(f64),
    Ref(String),
    Neg(Box<Expr>),
    Bin(char, Box<Expr>, Box<Expr>),
    Call(Func, Vec<Expr>),
}

impl Expr {
    /// Field keys the formula reads.
    pub fn refs(&self) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        self.collect_refs(&mut out);
        out
    }

    fn collect_refs(&self, out: &mut BTreeSet<String>) {
        match self {
            Self::Num(_) => {}
            Self::Ref(key) => {
                out.insert(key.clone());
            }
            Self::Neg(e) => e.collect_refs(out),
            Self::Bin(_, a, b) => {
                a.collect_refs(out);
                b.collect_refs(out);
            }
            Self::Call(_, args) => args.iter().for_each(|a| a.collect_refs(out)),
        }
    }

    /// `None` when a referenced value is missing, on division by zero or a non-finite result.
    pub fn eval(&self, values: &HashMap<String, f64>) -> Option<f64> {
        let result = match self {
            Self::Num(n) => *n,
            Self::Ref(key) => *values.get(key)?,
            Self::Neg(e) => -e.eval(values)?,
            Self::Bin(op, a, b) => {
                let (a, b) = (a.eval(values)?, b.eval(values)?);
                match op {
                    '+' => a + b,
                    '-' => a - b,
                    '*' => a * b,
                    _ if b == 0.0 => return None,
                    _ => a / b,
                }
            }
            Self::Call(func, args) => {
                let args = args
                    .iter()
                    .map(|a| a.eval(values))
                    .collect::<Option<Vec<_>>>()?;
                func.apply(&args)
            }
        };
        result.is_finite().then_some(result)
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Num(f64),
    Ident(String),
    Op(char),
    Open,
    Close,
    Comma,
}

fn syntax(at: usize) -> FormulaError {
    FormulaError::Syntax {
        at: u32::try_from(at).unwrap_or(u32::MAX),
    }
}

/// Tokens with the char offset where each starts.
fn tokenize(chars: &[char]) -> Result<Vec<(usize, Token)>, FormulaError> {
    let mut tokens = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        let start = i;
        let digits_from = |mut j: usize| {
            while j < chars.len() && chars[j].is_ascii_digit() {
                j += 1;
            }
            j
        };
        let token = if c.is_whitespace() {
            i += 1;
            continue;
        } else if c.is_ascii_digit() {
            i = digits_from(i);
            if chars.get(i) == Some(&'.') && chars.get(i + 1).is_some_and(char::is_ascii_digit) {
                i = digits_from(i + 1);
            }
            let text: String = chars[start..i].iter().collect();
            Token::Num(text.parse().map_err(|_| syntax(start))?)
        } else if c.is_ascii_alphabetic() || c == '_' {
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            Token::Ident(chars[start..i].iter().collect())
        } else {
            i += 1;
            match c {
                '+' | '-' | '*' | '/' => Token::Op(c),
                '(' => Token::Open,
                ')' => Token::Close,
                ',' => Token::Comma,
                _ => return Err(syntax(start)),
            }
        };
        tokens.push((start, token));
    }
    Ok(tokens)
}

struct Parser {
    tokens: Vec<(usize, Token)>,
    pos: usize,
    end: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.pos).map(|(_, t)| t)
    }

    /// Offset of the next token, or the end of the input.
    fn here(&self) -> usize {
        self.tokens.get(self.pos).map_or(self.end, |(at, _)| *at)
    }

    fn next(&mut self) -> Option<Token> {
        let token = self.peek().cloned();
        self.pos += 1;
        token
    }

    /// Precedence climbing; every binary operator is left associative.
    fn expr(&mut self, min_bp: u8) -> Result<Expr, FormulaError> {
        let mut left = self.prefix()?;
        while let Some(&Token::Op(op)) = self.peek() {
            let bp = if matches!(op, '+' | '-') { 1 } else { 2 };
            if bp < min_bp {
                break;
            }
            self.pos += 1;
            let right = self.expr(bp + 1)?;
            left = Expr::Bin(op, Box::new(left), Box::new(right));
        }
        Ok(left)
    }

    fn prefix(&mut self) -> Result<Expr, FormulaError> {
        let at = self.here();
        match self.next() {
            Some(Token::Num(n)) => Ok(Expr::Num(n)),
            Some(Token::Op('-')) => Ok(Expr::Neg(Box::new(self.expr(3)?))),
            Some(Token::Open) => {
                let inner = self.expr(0)?;
                self.expect_close()?;
                Ok(inner)
            }
            Some(Token::Ident(name)) if self.peek() == Some(&Token::Open) => self.call(name),
            Some(Token::Ident(name)) => Ok(Expr::Ref(name)),
            _ => Err(syntax(at)),
        }
    }

    fn call(&mut self, name: String) -> Result<Expr, FormulaError> {
        let Some(func) = Func::from_name(&name) else {
            return Err(FormulaError::UnknownFunction { name });
        };
        self.pos += 1; // "("
        let mut args = Vec::new();
        if self.peek() != Some(&Token::Close) {
            loop {
                args.push(self.expr(0)?);
                if self.peek() != Some(&Token::Comma) {
                    break;
                }
                self.pos += 1;
            }
        }
        self.expect_close()?;
        if !func.arg_count_ok(args.len()) {
            return Err(FormulaError::WrongArgCount { name });
        }
        Ok(Expr::Call(func, args))
    }

    fn expect_close(&mut self) -> Result<(), FormulaError> {
        let at = self.here();
        match self.next() {
            Some(Token::Close) => Ok(()),
            _ => Err(syntax(at)),
        }
    }
}

/// Parses a formula such as `floor((str - 10) / 2)`.
pub fn parse(src: &str) -> Result<Expr, FormulaError> {
    let chars: Vec<char> = src.chars().collect();
    if chars.len() > MAX_FORMULA_LEN as usize {
        return Err(FormulaError::TooLong {
            max: MAX_FORMULA_LEN,
        });
    }
    let mut parser = Parser {
        tokens: tokenize(&chars)?,
        pos: 0,
        end: chars.len(),
    };
    let expr = parser.expr(0)?;
    if parser.pos < parser.tokens.len() {
        return Err(syntax(parser.here()));
    }
    Ok(expr)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use std::collections::{BTreeSet, HashMap};

    fn values(pairs: &[(&str, f64)]) -> HashMap<String, f64> {
        pairs.iter().map(|(k, v)| ((*k).into(), *v)).collect()
    }

    fn eval(src: &str, pairs: &[(&str, f64)]) -> Option<f64> {
        parse(src).unwrap().eval(&values(pairs))
    }

    #[rstest]
    #[case::precedence("2+3*4", 14.0)]
    #[case::parentheses("(2+3)*4", 20.0)]
    #[case::left_associative_minus("10-4-3", 3.0)]
    #[case::left_associative_divide("8/2/2", 2.0)]
    #[case::unary_minus("-2*3", -6.0)]
    #[case::double_unary_minus("--2", 2.0)]
    #[case::decimals("1.5*2", 3.0)]
    #[case::whitespace("  2 +\t3 ", 5.0)]
    #[case::floor("floor(7/2)", 3.0)]
    #[case::floor_negative("floor(-3.5)", -4.0)]
    #[case::ceil("ceil(3.2)", 4.0)]
    #[case::round_half_up("round(2.5)", 3.0)]
    #[case::round_half_away_from_zero("round(-2.5)", -3.0)]
    #[case::abs("abs(-4)", 4.0)]
    #[case::min_many("min(5, 2, 9)", 2.0)]
    #[case::max_many("max(5, 2, 9)", 9.0)]
    #[case::min_single("min(7)", 7.0)]
    #[case::nested("floor((16-10)/2)", 3.0)]
    fn evaluates_expressions(#[case] src: &str, #[case] expected: f64) {
        assert_eq!(eval(src, &[]), Some(expected));
    }

    #[test]
    fn identifiers_resolve_to_their_values() {
        assert_eq!(
            eval(
                "floor((str - 10) / 2) + bonus_1",
                &[("str", 16.0), ("bonus_1", 2.0)]
            ),
            Some(5.0)
        );
    }

    #[test]
    fn a_field_may_be_named_like_a_function() {
        let expr = parse("max + 1").unwrap();

        assert_eq!(expr.eval(&values(&[("max", 4.0)])), Some(5.0));
        assert_eq!(expr.refs(), BTreeSet::from(["max".to_string()]));
    }

    #[rstest]
    #[case::missing_value("str + 1")]
    #[case::division_by_zero("1/0")]
    #[case::zero_over_zero("0/0")]
    #[case::division_by_computed_zero("4/(2-2)")]
    fn evaluates_to_none(#[case] src: &str) {
        assert_eq!(eval(src, &[]), None);
    }

    #[test]
    fn refs_lists_field_keys_but_not_function_names() {
        let expr = parse("floor((str - 10) / 2) + max(dex, str, 3)").unwrap();

        assert_eq!(
            expr.refs(),
            BTreeSet::from(["dex".to_string(), "str".to_string()])
        );
    }

    #[rstest]
    #[case::dangling_operator("2+", 2)]
    #[case::unclosed_parenthesis("(1", 2)]
    #[case::two_numbers("1 2", 2)]
    #[case::empty("", 0)]
    #[case::bad_character("3 $ 4", 2)]
    #[case::stray_closing("1)", 1)]
    #[case::leading_operator("*2", 0)]
    #[case::trailing_comma("max(1,)", 6)]
    fn parse_errors_carry_the_char_offset(#[case] src: &str, #[case] at: u32) {
        assert_eq!(parse(src).unwrap_err(), FormulaError::Syntax { at });
    }

    #[test]
    fn unknown_functions_are_rejected_by_name() {
        assert_eq!(
            parse("sqrt(4)").unwrap_err(),
            FormulaError::UnknownFunction {
                name: "sqrt".into()
            }
        );
    }

    #[rstest]
    #[case::floor_none("floor()", "floor")]
    #[case::floor_two("floor(1, 2)", "floor")]
    #[case::abs_two("abs(1, 2)", "abs")]
    #[case::min_none("min()", "min")]
    #[case::max_none("max()", "max")]
    fn wrong_argument_counts_are_rejected_by_name(#[case] src: &str, #[case] name: &str) {
        assert_eq!(
            parse(src).unwrap_err(),
            FormulaError::WrongArgCount { name: name.into() }
        );
    }

    #[test]
    fn a_formula_over_the_length_limit_is_rejected() {
        let src = "1".repeat(MAX_FORMULA_LEN as usize + 1);

        assert_eq!(
            parse(&src).unwrap_err(),
            FormulaError::TooLong {
                max: MAX_FORMULA_LEN
            }
        );
    }

    #[rstest]
    #[case::parentheses(format!("{}1{}", "(".repeat(127), ")".repeat(127)))]
    #[case::unary_minus(format!("{}1", "-".repeat(255)))]
    #[case::function_calls(format!("{}1{}", "abs(".repeat(50), ")".repeat(50)))]
    fn a_formula_at_the_length_limit_nests_without_overflow(#[case] src: String) {
        assert!(src.chars().count() <= MAX_FORMULA_LEN as usize);

        let expr = parse(&src).unwrap();

        assert!(expr.refs().is_empty());
        assert!(expr.eval(&HashMap::new()).is_some());
    }
}
