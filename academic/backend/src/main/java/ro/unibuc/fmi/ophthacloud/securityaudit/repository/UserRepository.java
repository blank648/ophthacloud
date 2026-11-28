package ro.unibuc.fmi.ophthacloud.securityaudit.repository;

import java.util.Collection;
import java.util.List;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserRole;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import ro.unibuc.fmi.ophthacloud.securityaudit.entity.UserEntity;

public interface UserRepository extends JpaRepository<UserEntity, UUID> {
    Optional<UserEntity> findByEmail(String email);
    Optional<UserEntity> findByIdAndActiveTrue(UUID id);

    boolean existsByIdAndRoleAndActiveTrue(UUID id, UserRole role);
    List<UserEntity> findByRoleAndActiveTrueOrderByEmail(UserRole role);
    List<UserEntity> findByRoleAndIdIn(UserRole role, Collection<UUID> ids);
}
