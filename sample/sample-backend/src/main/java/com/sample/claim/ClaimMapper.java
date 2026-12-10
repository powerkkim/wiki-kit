package com.sample.claim;

@Mapper
public interface ClaimMapper {
    List<Claim> selectClaims(ClaimCond cond);
    Claim selectOne(String id);
    int upsertClaim(Claim claim);
    int updateStatus(String id, String status);
    int insertHist(String id, String action);
    int deleteClaim(String id);
}
