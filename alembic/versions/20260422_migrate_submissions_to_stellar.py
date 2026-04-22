"""migrate submissions to stellar fields

Revision ID: 20260422_migrate_submissions_to_stellar
Revises: 
Create Date: 2026-04-22
"""

from alembic import op
import sqlalchemy as sa


revision = "20260422_migrate_submissions_to_stellar"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("prediction_proofs", sa.Column("ledger_sequence", sa.Integer(), nullable=True))
    op.add_column("prediction_proofs", sa.Column("explorer_url", sa.Text(), nullable=True))
    op.add_column(
        "prediction_proofs",
        sa.Column("chain_network", sa.Text(), nullable=True, server_default="stellar-testnet"),
    )
    op.execute("UPDATE prediction_proofs SET explorer_url = etherscan_url WHERE explorer_url IS NULL")

    with op.batch_alter_table("prediction_proofs") as batch:
        batch.drop_column("etherscan_url")
        batch.drop_column("block_number")


def downgrade():
    op.add_column("prediction_proofs", sa.Column("etherscan_url", sa.Text(), nullable=True))
    op.add_column("prediction_proofs", sa.Column("block_number", sa.Integer(), nullable=True))
    op.execute("UPDATE prediction_proofs SET etherscan_url = explorer_url WHERE etherscan_url IS NULL")

    with op.batch_alter_table("prediction_proofs") as batch:
        batch.drop_column("chain_network")
        batch.drop_column("explorer_url")
        batch.drop_column("ledger_sequence")
