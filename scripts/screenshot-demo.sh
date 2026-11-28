#!/bin/sh
# Crea un proyecto Flutter de demostración para las capturas del README: código de ejemplo (sin código real
# de nadie), varias ramas locales y remotas (para el menú de ramas) y un archivo con cambios sin commit.
#   scripts/screenshot-demo.sh [carpeta]     (por defecto: /tmp/wallet_app)
set -eu
DIR="${1:-/tmp/wallet_app}"
REMOTE="$DIR.remote.git"
rm -rf "$DIR" "$REMOTE"
mkdir -p "$DIR/lib/models" "$DIR/lib/screens" "$DIR/test"
cd "$DIR"

cat > pubspec.yaml <<'EOF'
name: wallet_app
description: Demo app for the IntelliJ Toolbar screenshots.
version: 1.2.0+12

environment:
  sdk: ">=3.4.0 <4.0.0"

dependencies:
  flutter:
    sdk: flutter
  intl: ^0.19.0
EOF

cat > analysis_options.yaml <<'EOF'
analyzer:
  errors:
    deprecated_member_use: ignore   # material.dart → material_ui en Flutter recientes: sin avisos en las capturas
EOF

cat > lib/main.dart <<'EOF'
import 'package:flutter/material.dart';

import 'screens/wallet_screen.dart';

void main() => runApp(const WalletApp());

class WalletApp extends StatelessWidget {
  const WalletApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Wallet',
      theme: ThemeData(colorSchemeSeed: Colors.indigo),
      home: const WalletScreen(),
    );
  }
}
EOF

cat > lib/models/transaction.dart <<'EOF'
/// A single movement in the wallet.
class Transaction {
  const Transaction({required this.title, required this.amount, required this.date});

  final String title;
  final double amount;
  final DateTime date;

  bool get isIncome => amount > 0;

  String get sign => isIncome ? '+' : '−';
}
EOF

cat > lib/screens/wallet_screen.dart <<'EOF'
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../models/transaction.dart';

/// Shows the balance and the latest transactions.
class WalletScreen extends StatefulWidget {
  const WalletScreen({super.key});

  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  static const _currency = 'USD';
  final _format = NumberFormat.simpleCurrency(name: _currency);

  final List<Transaction> _transactions = [
    Transaction(title: 'Salary', amount: 2450.00, date: DateTime(2026, 11, 1)),
    Transaction(title: 'Groceries', amount: -86.40, date: DateTime(2026, 11, 3)),
    Transaction(title: 'Coffee', amount: -4.50, date: DateTime(2026, 11, 4)),
  ];

  double get balance => _transactions.fold<double>(0, (sum, t) => sum + t.amount);

  @override
  Widget build(BuildContext context) {
    // TODO: load transactions from the API
    return Scaffold(
      appBar: AppBar(title: const Text('My Wallet')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(24),
            child: Text(_format.format(balance), style: Theme.of(context).textTheme.displaySmall),
          ),
          for (final t in _transactions)
            ListTile(
              title: Text(t.title),
              trailing: Text(_format.format(t.amount)),
              leading: Icon(t.isIncome ? Icons.arrow_downward : Icons.arrow_upward),
            ),
        ],
      ),
    );
  }
}
EOF

cat > test/wallet_test.dart <<'EOF'
import 'package:flutter_test/flutter_test.dart';
import 'package:wallet_app/models/transaction.dart';

void main() {
  test('income is positive', () {
    final t = Transaction(title: 'Salary', amount: 10, date: DateTime(2026));
    expect(t.isIncome, isTrue);
  });
}
EOF

git init -q -b main
git config user.name "Demo"
git config user.email "demo@example.com"
git add -A && git commit -qm "Initial wallet screen"
git init -q --bare "$REMOTE"
git remote add origin "$REMOTE"
for b in develop feature/login feature/payments feature/dark-mode bugfix/crash-on-start release/1.2; do
  git checkout -q -b "$b" main
  echo "// $b" >> lib/main.dart
  git commit -qam "Work on $b"
done
git checkout -q main
git push -q origin main develop feature/payments release/1.2
git branch -q --set-upstream-to=origin/main main
git checkout -q -b feature/statements
echo "  // statements: export to PDF" >> lib/screens/wallet_screen.dart   # cambio sin commit
echo "Demo creado en $DIR (rama feature/statements, con un cambio sin commit)."
