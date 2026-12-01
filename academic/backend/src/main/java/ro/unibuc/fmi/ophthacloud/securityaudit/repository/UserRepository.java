package ro.unibuc.fmi.ophthacloud.securityaudit.repository;

import java.util.Collection;
import java.util.List;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserRole;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import ro.unibuc.fmi.ophthacloud.securityaudit.api.UserAccountInfo;
import ro.unibuc.fmi.ophthacloud.securityaudit.entity.UserEntity;

public interface UserRepository extends JpaRepository<UserEntity, UUID> {
    Optional<UserEntity> findByEmail(String email);
    Optional<UserEntity> findByIdAndActiveTrue(UUID id);

    @Query("""
            select new ro.unibuc.fmi.ophthacloud.securityaudit.api.UserAccountInfo(u.id, u.email, u.active)
            from UserEntity u where u.id in :userIds
            """)
    List<UserAccountInfo> accountInfoByIds(Collection<UUID> userIds);

    boolean existsByIdAndRoleAndActiveTrue(UUID id, UserRole role);
    List<UserEntity> findByRoleAndActiveTrueOrderByEmail(UserRole role);
    List<UserEntity> findByRoleAndIdIn(UserRole role, Collection<UUID> ids);
}
