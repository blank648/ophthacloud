package ro.unibuc.fmi.ophthacloud.common;

import java.util.Arrays;
import org.postgresql.util.PSQLException;
import org.hibernate.exception.ConstraintViolationException;

public final class DatabaseConstraints {
    private DatabaseConstraints() {}

    public static boolean matches(Throwable failure, String... names) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof PSQLException pg && pg.getServerErrorMessage() != null
                    && Arrays.asList(names).contains(pg.getServerErrorMessage().getConstraint())) {
                return true;
            }
            if (cause instanceof ConstraintViolationException constraint
                    && Arrays.asList(names).contains(constraint.getConstraintName())) {
                return true;
            }
        }
        return false;
    }
}
