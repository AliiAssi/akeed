"""guest_usage"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "guest_usage",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("who", sa.String(64), nullable=False),
        sa.Column("reads", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("day", "who", name=op.f("pk_guest_usage")),
    )


def downgrade() -> None:
    op.drop_table("guest_usage")
