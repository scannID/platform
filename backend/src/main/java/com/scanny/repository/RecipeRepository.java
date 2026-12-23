package com.scanny.repository;

import com.scanny.entity.Recipe;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RecipeRepository extends JpaRepository<Recipe, String> {

    List<Recipe> findByBusiness_IdAndActiveTrueOrderByNameAsc(String businessId);

    List<Recipe> findByBusiness_IdOrderByNameAsc(String businessId);

    Optional<Recipe> findByIdAndBusiness_Id(String id, String businessId);
}
